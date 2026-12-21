import { compareText } from "../../../core/i18n/compare";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Rule, Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useDomainChoice } from "../../../core/domain/domain";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import type { System } from "../../../core/kinds/system";
import { referenceQuery } from "../../../core/kinds/queries";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { rulesQuery } from "../../../core/rules";
import { groupPlace } from "../../../core/units/group";
import { firstUnitsQuery, unitsByIds, unitsQuery } from "../../../core/units/lists";
import { useFolders } from "../../../core/units/useFolders";
import { asFields, type FieldSchema } from "../../schema";
import { asEvents, eventsOf, type DetectorEvent } from "../events";
import { rivals } from "../family";
import { useFirstUnits } from "../../useFirstUnits";
import type { WizardDraft } from "./draft";
import type { Picked } from "./facets";
import {
  choicesOf,
  limitOf,
  refusalOf,
  sameOn,
  worldOf,
  type Ask,
  type Choice,
  type Refusal,
  type Stream,
  type World,
} from "./plan";
import { firesOther } from "./groups";
import { suits } from "./rules";
import { offeredOf, pickedOf } from "./eventPick";
import { useFolderCameras } from "./useFolderCameras";

const NONE: readonly Unit[] = [];

/** Вид детектора, который создаёт оператор. */
export function detectorKind({ kinds, can }: System): UnitKind | undefined {
  if (!can("createOperation")) return undefined;
  return [...kinds.values()].find(
    (k) => k.implements?.includes("vms.detector/1") && k.capabilities?.includes("create") && k.createParents?.length,
  );
}
/** Под объектом этого вида мастер создаёт детекторы. */
export const takesDetectors = (system: System, kind: string) =>
  system.allows("DETECTORS_SETUP") && detectorKind(system)?.createParents?.includes(kind) === true;

type NamedEvent = DetectorEvent & { label: string; ends: boolean };
export interface WizardPlan {
  ready: boolean;
  error: unknown;
  kind: UnitKind;
  schema: FieldSchema;
  /** Камеры, из которых выбирают */
  cameras: readonly Unit[];
  /** Камер больше, чем в списке: остальные находит поиск */
  more: boolean;
  /** Прочитаны детекторы всех камер, а не только отмеченных: можно сказать, где такого ещё нет */
  allDetectors: boolean;
  query: string;
  search: (query: string) => void;
  names: { servers: ReadonlyMap<unknown, string> };
  /** Отбор камер: папки, которой больше нет, в нём нет */
  facets: Picked;
  choices: Choice[];
  choice: Choice | null;
  world: World;
  /** Повтор, поток и включение — как выбрал человек */
  ask: Ask;
  /** Чем камера не подходит; again — разрешён ли повтор, по умолчанию как выбрал человек */
  refusal: (choice: Choice, camera: Unit, again?: boolean) => Refusal | null;
  /** Почему камера не подходит; "" — подходит */
  why: (choice: Choice, camera: Unit, again?: boolean) => string;
  /** Подсказка к причине; "" — та же, что причина */
  whyTip: (choice: Choice, camera: Unit) => string;
  /** Аналитика, с которой вместе нельзя: текст и детектор, который мешает; null — ничего не мешает */
  clash: (choice: Choice, camera: Unit) => { text: string; unit: Unit } | null;
  /** Сколько таких детекторов на камере: на потоке (по умолчанию выбранном) или на всех */
  same: (choice: Choice, camera: Unit, any?: boolean, stream?: number) => number;
  /** Подходящая камера, на которой такой уже есть: каким по счёту будет новый; "" — первым */
  oneMore: (choice: Choice, camera: Unit) => string;
  /** Переключатель повтора нужен: хотя бы одна камера разрешает больше одного такого */
  againShown: (choice: Choice) => boolean;
  /** Наибольший предел больше одного; 0 — без предела */
  againMax: (choice: Choice) => number;
  /** Потоки, из которых выбирают: первой камеры, у которой их больше одного */
  streams: readonly Stream[];
  /** Подходящих камер, на которых такой уже есть */
  repeats: number;
  /** Камеры, которые получат детектор */
  fit: Unit[];
  /** Причина — сколько выбранных камер пропустим */
  skipped: ReadonlyMap<string, number>;
  /** События нового детектора, на которые мастер создаст правила: отмеченные */
  events: NamedEvent[];
  /** События, из которых выбирают на шаге «Правило»: поле вида могло оставить одно */
  offered: NamedEvent[];
  eventsOf: (choice: Choice) => NamedEvent[];
  /** Можно ли вообще завести правило */
  withRules: boolean;
  /** По правилу на каждый новый детектор: одно правило на все система не исполнит */
  perDetector: boolean;
  /** Запись умеет писать в названный архив */
  toArchive: boolean;
  /** Правила, которые уже ждут такое событие */
  rules: Rule[];
}

/** Что известно мастеру: чтение системы и выбор человека. */
export function usePlan(draft: WizardDraft, kind: UnitKind): WizardPlan {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const domain = useDomainChoice();
  const only = draft.camera?.uid ?? null;
  const { selectMax, pageMax, idsMax } = system.limits;
  const [query, setQuery] = useState("");
  const inDomain = domain === null ? {} : { domainId: domain };
  const listed = useFirstUnits({ implements: "vms.camera/1", ...inDomain }, selectMax, query, !only);
  // Черновик живёт долго: его папку могли удалить
  const tree = useFolders(!only);
  const { folder: at, ...otherFacets } = draft.facets ?? {};
  const gone = at !== undefined && tree.ready && !groupPlace(at) && !tree.get(at);
  // Камер больше, чем в списке: камеры выбранной папки и её подпапок читаем отдельно
  const inFolder = useFolderCameras(
    (listed.base?.length ?? 0) < selectMax || gone ? undefined : at,
    inDomain,
    selectMax,
  );
  const ofFolder = inFolder.list ?? NONE;
  const known = new Map([...(listed.base ?? NONE), ...(listed.list ?? NONE), ...ofFolder].map((c) => [c.uid, c]));
  const servers = useQuery(unitsQuery({ implements: "vms.server/1" })).data ?? NONE;
  const some = useQuery(firstUnitsQuery({ implements: "vms.detector/1", ...(!only && inDomain) }, pageMax));
  // Выбранные камеры могли и не войти в список: их нашли поиском или выбрали до перезагрузки
  const lost = listed.base || only ? draft.cameras.filter((uid) => !known.has(uid)) : [];
  const extra = useQuery({
    queryKey: ["units", "wizardCameras", lost],
    enabled: lost.length > 0,
    queryFn: () => unitsByIds(lost, idsMax),
    placeholderData: keepPreviousData,
  });
  for (const c of extra.data ?? NONE) known.set(c.uid, c);
  const chosen = new Set(draft.cameras);
  const picked = [...known.values()].filter((c) => chosen.has(c.uid));
  // Детекторов больше страницы — у выбранных камер читаем свои, иначе создадим второй такой же
  const partial = (some.data?.length ?? 0) > pageMax;
  const asked = partial ? picked.filter((c) => c.hasChildren !== false).map((c) => c.uid) : [];
  const own = useQueries({
    queries: asked.map((uid) => unitsQuery({ implements: "vms.detector/1", parentId: uid })),
  });
  const detectors = new Map([...(some.data ?? NONE), ...own.flatMap((o) => o.data ?? NONE)].map((d) => [d.uid, d]));
  // Потоки камер: первая страница, а потоков больше — у выбранных камер свои
  const firstStreams = useQuery(
    firstUnitsQuery({ implements: "vms.stream/1", ...(only ? { parentId: only } : inDomain) }, pageMax),
  );
  const moreStreams = (firstStreams.data?.length ?? 0) > pageMax ? picked.map((c) => c.uid) : [];
  const ownStreams = useQueries({
    queries: moreStreams.map((uid) => unitsQuery({ implements: "vms.stream/1", parentId: uid })),
  });
  const streamsBy = new Map<string, Stream[]>();
  for (const u of new Map(
    [...(firstStreams.data ?? NONE), ...ownStreams.flatMap((o) => o.data ?? NONE)].map((u) => [u.uid, u]),
  ).values()) {
    if (!u.parentId) continue;
    const list = streamsBy.get(u.parentId) ?? [];
    streamsBy.set(u.parentId, [
      ...list,
      { id: typeof u.properties["streamId"] === "string" ? u.properties["streamId"] : u.uid, name: u.name },
    ]);
  }
  // Основной — первым
  for (const [uid, list] of streamsBy)
    streamsBy.set(
      uid,
      list.toSorted((a, b) => Number(b.id === "main") - Number(a.id === "main")),
    );

  const rules = useQuery({
    ...rulesQuery,
    enabled: system.can("listRules"),
  });
  // Правило новых детекторов запускает любой из них: «любое из событий» умеет не каждая система
  const whenAny = useQuery(referenceQuery).data?.ruleFeatures?.includes("whenAny") === true;

  const schema = asFields(kind.schema);
  const label = (field: string, code: string) => text(schema.properties?.[field]?.["x-enum-labels"]?.[code]) || code;
  const suited = (list: readonly Unit[]) =>
    list.filter((c) => kind.createParents?.includes(c.kind)).toSorted((a, b) => compareText(a.name, b.name, true));
  const cameras = suited(
    only ? picked : [...new Map([...(listed.list ?? NONE), ...ofFolder].map((c) => [c.uid, c])).values()],
  );
  const field: (FieldSchema & { "x-conflicts"?: World["conflicts"] }) | undefined =
    schema.properties?.["analyticsKind"];
  const conflicts = field?.["x-conflicts"];
  // Мешает и детектор чужой камеры того же сервера, а сервер детектора — сервер его камеры
  const parents = [...detectors.values()].flatMap((d) =>
    rivals(conflicts, d.properties["analyticsKind"]).length && d.parentId && !known.has(d.parentId) ? d.parentId : [],
  );
  const near = useQuery({
    queryKey: ["units", "wizardNear", [...new Set(parents)].toSorted()],
    enabled: parents.length > 0,
    queryFn: () => unitsByIds([...new Set(parents)], idsMax),
    placeholderData: keepPreviousData,
  });
  const world = worldOf(
    [...known.values(), ...(near.data ?? NONE)],
    [...detectors.values()],
    servers,
    conflicts,
    streamsBy,
  );
  const cameraNames = new Map([...known.values(), ...(near.data ?? NONE)].map((c) => [c.uid, c.name]));
  const choices = choicesOf(schema, suited(only ? picked : (listed.base ?? NONE)), label);
  const choice = choices.find((c) => c.key === draft.choice) ?? null;

  // Камеры, на которых мастер создаёт детекторы: у мастера с камеры — она одна
  const scope = only ? picked : cameras;
  const againShown = (what: Choice) => scope.some((c) => limitOf(what, c) !== 1);
  const againMax = (what: Choice) => Math.max(0, ...scope.map((c) => limitOf(what, c)).filter((m) => m > 1));
  const ask: Ask = {
    again: !!draft.again && choice !== null && againShown(choice),
    stream: draft.stream ?? 0,
    enabled: draft.enabled,
  };
  const refusal = (what: Choice, camera: Unit, again = ask.again) =>
    refusalOf(what, camera, world, { ...ask, again }, cameraNames);
  // Аналитику называем видом, шаблон камеры — именем детектора
  const clashName = ({ name, properties: { analyticsKind: code } }: Unit) =>
    typeof code === "string" ? label("analyticsKind", code) : name;
  const why = (what: Choice, camera: Unit, again?: boolean) => {
    const r = refusal(what, camera, again);
    if (!r) return "";
    switch (r.code) {
      case "clash":
        return t("det.wz.no.clash", { name: clashName(r.unit) });
      case "clashAt":
        return t("det.wz.no.clashAt", { name: clashName(r.unit), camera: r.camera });
      case "builtin":
        return t("det.wz.no.builtin", { name: r.unit.name });
      case "limit":
        return t("det.wz.no.limit", { n: r.max, max: r.max });
      default:
        return t(`det.wz.no.${r.code}`);
    }
  };
  const whyTip = (what: Choice, camera: Unit) => {
    const r = refusal(what, camera);
    return r?.code === "builtin" ? t("det.wz.builtinTip", { name: r.builtin }) : "";
  };
  const clash = (what: Choice, camera: Unit) => {
    const refused = what.values["analyticsKind"] === undefined ? null : refusal(what, camera);
    if (refused?.code !== "clash" && refused?.code !== "clashAt") return null;
    const codes = rivals(conflicts, what.values["analyticsKind"]);
    const near = (world.byServer.get(camera.properties["serverId"]) ?? []).filter(
      (d) => d.properties["enabled"] !== false && codes.includes(String(d.properties["analyticsKind"])),
    );
    // Причина называет камеры мешающих детекторов: без них человек не знает, где их искать
    const at = [...new Set(near.flatMap((d) => (d.parentId && cameraNames.get(d.parentId)) || []))];
    const name = clashName(refused.unit);
    const text = at.length
      ? t("det.wz.clashAt", {
          name,
          n: near.length,
          count: at.length,
          cameras: at.slice(0, 2).join("», «"),
          more: at.length > 2 ? ` +${at.length - 2}` : "",
        })
      : t("det.wz.clash", { name, n: near.length });
    return { text, unit: refused.unit };
  };
  const same = (what: Choice, camera: Unit, any = false, stream = ask.stream) =>
    sameOn(what, camera, world, stream, any);
  const oneMore = (what: Choice, camera: Unit) => {
    const n = same(what, camera);
    if (!n || !ask.again) return "";
    const max = limitOf(what, camera);
    if (max && n >= max) return "";
    return max ? t("det.wz.again.of", { n: n + 1, max }) : t("det.wz.again.n", { n: n + 1 });
  };
  const fit: Unit[] = [];
  const skipped = new Map<string, number>();
  let repeats = 0;
  for (const camera of choice ? suited(picked) : []) {
    const reason = choice ? why(choice, camera) : "";
    if (reason) skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
    else fit.push(camera);
    if (!reason && choice && same(choice, camera)) repeats++;
  }

  const parent = system.kinds.get(kind.createParents?.[0] ?? "");
  // Вид без своих событий, который поднимает other, — правило слушает только новый детектор (прототип 152)
  const eventsBy = (what: Choice) =>
    (firesOther(what) ? [{ event: "other", match: {} }] : eventsOf(what.values, asEvents(schema))).map((e) => {
      const about = parent?.events?.find((x) => x.id === e.event);
      return { ...e, label: text(about?.label) || e.event, ends: about?.ends === true };
    });
  const offered = choice ? offeredOf(eventsBy(choice), { ...choice.values, ...draft.values }) : [];
  const events = choice ? pickedOf(offered, draft.events?.[choice.key]) : [];
  return {
    ready:
      (only
        ? extra.isSuccess
        : listed.base !== undefined && (!lost.length || (extra.isSuccess && !extra.isPlaceholderData))) &&
      some.isSuccess &&
      firstStreams.isSuccess &&
      own.every((o) => o.data) &&
      ownStreams.every((o) => o.data) &&
      inFolder.ready,
    error: listed.error ?? some.error ?? extra.error ?? inFolder.error ?? own.find((o) => o.error)?.error ?? null,
    kind,
    schema,
    cameras,
    more: inFolder.list ? inFolder.more : listed.more,
    allDetectors: some.isSuccess && !partial,
    query,
    search: setQuery,
    names: { servers: new Map(servers.map((u) => [u.uid, u.name])) },
    facets: gone ? otherFacets : (draft.facets ?? {}),
    choices,
    choice,
    world,
    ask,
    refusal,
    why,
    whyTip,
    clash,
    same,
    oneMore,
    againShown,
    againMax,
    streams: scope.map((c) => world.streams.get(c.uid) ?? []).find((list) => list.length > 1) ?? [],
    repeats,
    fit,
    skipped,
    events,
    offered,
    eventsOf: eventsBy,
    toArchive: asFields(parent?.actions?.find((a) => a.id === "record")?.params).properties?.["archive"] !== undefined,
    withRules: system.can("createRule") && parent?.actions?.some((a) => a.id === "record" && a.ruleAction) === true,
    perDetector: !whenAny && fit.length > 1 && choice !== null && firesOther(choice),
    rules: system.can("putRule") && system.can("getRule") ? (rules.data ?? []).filter((r) => suits(r, events)) : [],
  };
}
