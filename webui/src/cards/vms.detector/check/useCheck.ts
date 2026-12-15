import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  continueArchiveScan,
  createArchivePass,
  createArchivePassFrameLinks,
  createArchiveScan,
  deleteArchivePassVerdict,
  deleteArchiveScan,
  listArchivePasses,
  listArchivePassHits,
  listArchivePassVerdicts,
  putArchivePassVerdict,
} from "../../../core/api/gen/contract";
import type {
  ArchivePass,
  ArchivePassFrameLink,
  ArchivePassHit,
  ArchivePassVerdictPut,
  Unit,
} from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { isRecord, same, withValue } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useStreamMessages } from "../../../core/units/Live";
import type { Settings } from "../../../form/detectors/family";
import { asFields, type FieldSchema } from "../../../form/schema";
import { toast } from "../../../ui/toasts";

/** Сколько сработок размечают и на какой прогон останавливается (решение владельца 2026-12-15) */
export const SAMPLE = 50;
export const LIMIT = 500;
export const KEY = "archivePasses";
export type Verdict = ArchivePassVerdictPut["verdict"];
type Values = Record<string, unknown>;

/** Без снятых полей: в черновике они null, а в полном снимке их просто нет. */
function bare(v: unknown): unknown {
  if (!isRecord(v)) return v;
  return Object.fromEntries(
    Object.entries(v).flatMap(([k, x]) => (x === undefined || x === null ? [] : [[k, bare(x)]])),
  );
}
/** Ещё и без значений по умолчанию: «Человек», выбранный заново, и поле, которого нет, — одна настройка. */
function essence(v: unknown, schema: FieldSchema | undefined): unknown {
  if (v === undefined || v === null || same(v, schema?.default)) return undefined;
  if (!isRecord(v) || !schema?.properties) return bare(v);
  const own = Object.entries(v).flatMap(([k, x]) => {
    const left = essence(x, schema.properties?.[k]);
    return left === undefined ? [] : [[k, left] as const];
  });
  return own.length ? Object.fromEntries(own) : undefined;
}
/** Свойства вида: по ним отбирают снимок и узнают значения по умолчанию. */
export const useKindFields = (unit: Unit) => asFields(useSystem().kinds.get(unit.kind)?.schema).properties ?? {};
/** Снимок настроек для прогона: объект со всеми правками черновика, в том числе вложенными (neuralNet.standard).
 * Только свойства вида: чужое — 422. */
function useSnapshot(unit: Unit, own: Record<string, FieldSchema>): Values {
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  return snapshotOf(
    (draft?.edits ?? []).reduce((u, e) => withValue(u, e.path, e.value), unit),
    own,
  );
}
const snapshotOf = (unit: Unit, own: Record<string, FieldSchema>): Values =>
  Object.fromEntries(Object.entries(bare(unit.properties) as Values).filter(([name]) => name in own));

/** Хранилища с записью камеры: основное первым. */
function archivesOf(camera: Unit | null): string[] {
  const { archiveId, extraArchives } = camera?.properties ?? {};
  const extra = Array.isArray(extraArchives)
    ? (extraArchives as { archiveId?: unknown }[]).map((a) => a.archiveId)
    : [];
  return [...new Set([archiveId, ...extra])].filter((id): id is string => typeof id === "string");
}

// Без разметки проверка прогноза не даёт: система должна уметь и её
const NEEDS = [
  "createArchiveScan",
  "listArchivePasses",
  "listArchivePassHits",
  "listArchivePassVerdicts",
  "createArchivePass",
  "putArchivePassVerdict",
  "deleteArchivePassVerdict",
];
/** Чьи настройки у проверки: те, с которыми камера работает, те, что в окне, или уже другие. */
export type Role = "current" | "draft" | "other";
/** Две проверки: было и станет. */
export interface Pair {
  before: ArchivePass;
  after: ArchivePass;
}
/** Запуск: вышел, не вышел или сервер принял только проверку нынешних настроек */
export type Started = "yes" | "no" | "half";
export type Refusal = "builtin" | "noArchive" | "otherCluster" | null;

/** Проверка детектора на архиве: прогоны этого детектора и запуск нового. */
export function useCheck(unit: Unit, camera: Unit | null, settings: Settings) {
  const { can } = useSystem();
  const client = useQueryClient();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  // Выбор действует, пока настройки в окне те же
  const [chosen, setChosen] = useState<{ id: string; print: string } | null>(null);
  // С чем сравнивать: undefined — консоль выбирает сама, null — ни с чем
  const [against, setAgainst] = useState<string | null | undefined>(undefined);
  const offered = NEEDS.every(can);
  const fields = useKindFields(unit);
  const snapshot = useSnapshot(unit, fields);
  const current = snapshotOf(unit, fields);
  const list = useQuery({
    queryKey: [KEY, "of", unit.uid],
    enabled: offered,
    // Новые первыми: учебный сервер отдаёт старые первыми, хотя контракт обещает обратное
    queryFn: async () =>
      (await listArchivePasses({ detectorUid: unit.uid, source: "scan", limit: 200 })).items.toSorted(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
    // Ход прогона растёт на сервере: события потока о нём не обещаны
    refetchInterval: (q) => (q.state.data?.some((p) => p.state === "running") ? 1000 : false),
  });
  const refresh = () => client.invalidateQueries({ queryKey: [KEY] });
  const passes = list.data ?? [];
  // Отметки коллег и прогоны этого детектора. Пачка событий — одно чтение; чужие прогоны не читаем
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);
  useStreamMessages((m) => {
    if (!offered) return;
    const known = (id: string | undefined) =>
      passes.some((p) => p.id === id || client.getQueryData<ArchivePass | null>([KEY, "human", p.id])?.id === id);
    const ours =
      m.type === "stream.reset" ||
      (m.kind === "archivePassVerdict" && known(m.entityId)) ||
      (m.kind === "archivePass" && (m.type !== "entity.changed" || known(m.entityId)));
    if (!ours) return;
    clearTimeout(later.current);
    later.current = setTimeout(() => void refresh(), 300);
  });
  const settingsOf = (p: ArchivePass) => p.detector?.settings ?? {};
  const print = JSON.stringify(snapshot);
  const picked = passes.find((p) => p.id === chosen?.id);
  // Вернули настройки, которые уже проверяли, — показываем их проверку, а не последнюю
  const known = passes.find((p) => p.state !== "failed" && sameSettings(settingsOf(p), snapshot, fields));
  const pass = (chosen?.print === print ? picked : undefined) ?? known ?? picked ?? passes[0] ?? null;
  const act = async <T>(work: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    try {
      const done = await work();
      await refresh();
      return done;
    } catch (e) {
      toast(problemText(e));
      // Часть работы сервер мог сделать
      await refresh();
      return null;
    } finally {
      setBusy(false);
    }
  };
  const archives = archivesOf(camera);
  const refusal: Refusal = settings.builtin
    ? "builtin"
    : camera?.status?.observed?.["archiveJobs"] === false
      ? "otherCluster"
      : archives.length || camera === null
        ? null
        : "noArchive";
  const roleOf = (p: ArchivePass): Role =>
    sameSettings(settingsOf(p), current, fields)
      ? "current"
      : sameSettings(settingsOf(p), snapshot, fields)
        ? "draft"
        : "other";
  // Сравнить можно проверки с разными настройками на общей записи
  const rivals =
    pass && can("compareArchivePasses")
      ? passes.filter(
          (p) =>
            p.id !== pass.id &&
            p.state !== "failed" &&
            crosses(p, Date.parse(pass.from), Date.parse(pass.to)) &&
            !sameSettings(settingsOf(p), settingsOf(pass), fields),
        )
      : [];
  // Выбранная для сравнения не вышла: другую молча не подставляем
  const lost = passes.find((p) => p.id === against && p.state === "failed") ?? null;
  const rival =
    against === null || lost || pass?.state === "failed"
      ? null
      : (rivals.find((p) => p.id === against) ??
        rivals.find((p) => roleOf(p) === "current") ??
        // Настройки применили: «было» — проверка до них, а не последняя проба
        rivals.find((p) => passes.indexOf(p) > passes.indexOf(pass ?? p)) ??
        rivals[0] ??
        null);
  const pairOf = (a: ArchivePass, b: ArchivePass): Pair => {
    // Список — новые первыми. Нынешние настройки — «было», даже если их проверили позже
    const late = passes.indexOf(a) < passes.indexOf(b) ? a : b;
    const early = late === a ? b : a;
    return roleOf(late) === "current" && roleOf(early) === "draft"
      ? { before: late, after: early }
      : { before: early, after: late };
  };
  const scan = (archiveId: string, from: number, to: number, settings: Values) =>
    createArchiveScan({
      deviceId: camera?.uid ?? "",
      archiveId,
      detectorKind: String(settings["detectorKind"]),
      from: iso(from),
      to: iso(to),
      alarms: [],
      localOnly: true,
      maxEvents: LIMIT,
      recordRejected: true,
      settings,
      detectorUid: unit.uid,
    });
  /** Готовая проверка нынешних настроек на этой записи: второй раз её не запускают */
  const ready = (archiveId: string, from: number, to: number) =>
    passes.find(
      (p) =>
        (p.state === "done" || p.state === "running") &&
        !p.stopReason &&
        !p.partial &&
        p.archiveId === archiveId &&
        Date.parse(p.from) <= from &&
        Date.parse(p.to) >= to &&
        roleOf(p) === "current",
    ) ?? null;
  /** Прошлая проверка с другими настройками на этой записи: с ней сравнят, если нынешние не проверять */
  const prior = (from: number, to: number) =>
    passes.find(
      (p) => p.state !== "failed" && crosses(p, from, to) && !sameSettings(settingsOf(p), snapshot, fields),
    ) ?? null;
  /** null — сравнивать не с чем или человек не хочет */
  const pair = pass && rival ? pairOf(pass, rival) : null;
  // У пары смотрим на «станет»: «было» и должно отличаться от окна
  const judged = (pair?.after ?? pass)?.detector?.settings;
  return {
    offered,
    refusal,
    /** Запустить нельзя: причина — refusal; камеру консоль ещё читает — без причины */
    blocked: refusal !== null || camera === null,
    canStop: can("deleteArchiveScan"),
    canGoOn: can("continueArchiveScan") && refusal === null,
    archives,
    busy,
    loading: list.isPending,
    failed: list.isError,
    retry: () => void list.refetch(),
    passes,
    pass,
    choose: (id: string) => {
      setChosen({ id, print });
      setAgainst(undefined);
    },
    /** Настройки в окне уже не те, с которыми шёл прогон */
    outdated: judged !== undefined && !sameSettings(judged, snapshot, fields),
    canCompare: can("compareArchivePasses"),
    /** Настройки в окне не те, с которыми работает камера, и система умеет сравнивать */
    comparable: can("compareArchivePasses") && !sameSettings(current, snapshot, fields),
    ready,
    prior,
    start: async (archiveId: string, from: number, to: number, withCurrent: boolean): Promise<Started> => {
      if (!camera) return "no";
      const done = withCurrent ? ready(archiveId, from, to) : null;
      // Объект: запись внутри act линтер и TypeScript в переменной не видят
      const progress = { half: false };
      const made = await act(async () => {
        // Нынешние — первыми: в списке новая проверка встанет выше
        const base = withCurrent && !done ? await scan(archiveId, from, to, current) : null;
        progress.half = base !== null;
        // Время проверки сервер хранит до секунды: в одну секунду не узнать, какая новее
        if (base) await new Promise((next) => setTimeout(next, 1000));
        return { base, next: await scan(archiveId, from, to, snapshot) };
      });
      if (!made) return progress.half ? "half" : "no";
      setAgainst(done?.id ?? made.base?.passId ?? (withCurrent ? undefined : prior(from, to)?.id));
      if (made.next.passId) setChosen({ id: made.next.passId, print });
      return "yes";
    },
    rivals,
    rival,
    lost,
    pair,
    compareWith: setAgainst,
    roleOf,
    /** Поля, которые у двух проверок разные */
    differs: ({ before: a, after: b }: Pair) =>
      [...new Set([...Object.keys(settingsOf(a)), ...Object.keys(settingsOf(b))])].filter(
        (k) => !sameSettings({ [k]: settingsOf(a)[k] }, { [k]: settingsOf(b)[k] }, fields),
      ),
    stop: (p: ArchivePass) => void act(() => deleteArchiveScan(p.scanId ?? "")),
    goOn: (p: ArchivePass) => void act(() => continueArchiveScan(p.scanId ?? "")),
  };
}
export type Check = ReturnType<typeof useCheck>;

const crosses = (p: ArchivePass, from: number, to: number) => Date.parse(p.from) < to && from < Date.parse(p.to);
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
// Показ и имя на сработки не влияют: их правка прогон не старит (список — settings в контракте)
export const LOOKS: ReadonlySet<string> = new Set([
  "enabled",
  "showMask",
  "showTracks",
  "showTrackLifespan",
  "recordMask",
  "recordTracks",
]);
export function sameSettings(a: Values, b: Values, fields: Record<string, FieldSchema>): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (k) => LOOKS.has(k) || same(essence(a[k], fields[k]), essence(b[k], fields[k])),
  );
}

const verdictsOf = (id: string, limit: number) => ({
  queryKey: [KEY, "verdicts", id],
  queryFn: async () => (await listArchivePassVerdicts(id, { limit })).items,
});
/** Отметки людей на прогоне: разметка у него одна на всех. */
export function useMarking(pass: ArchivePass | null) {
  const { pageMax } = useSystem().limits;
  const ready = pass !== null && pass.state !== "running";
  const id = pass?.id ?? "";
  const human = useQuery({
    queryKey: [KEY, "human", id],
    enabled: ready,
    queryFn: async () => (await listArchivePasses({ basedOn: id, source: "human" })).items[0] ?? null,
  });
  const markId = human.data?.id;
  const verdicts = useQuery({ ...verdictsOf(markId ?? "", pageMax), enabled: markId !== undefined });
  return {
    human: human.data ?? null,
    markId,
    marks: new Map((verdicts.data ?? []).map((v) => [v.hitId, v])),
    loading: ready && (human.isPending || (markId !== undefined && verdicts.isPending)),
    failed: human.isError || verdicts.isError,
    retry: () => {
      for (const q of [human, verdicts]) if (q.isError) void q.refetch();
    },
  };
}
/** Выборка прогона и отметки людей на ней: их читают и строка под кадром, и сама проверка. */
export function useMarks(pass: ArchivePass | null) {
  const ready = pass !== null && pass.state !== "running";
  const id = pass?.id ?? "";
  const hits = useQuery({
    queryKey: ["passHits", id, pass?.coveredSec],
    enabled: ready,
    queryFn: async () => (await listArchivePassHits(id, { sample: SAMPLE })).items,
  });
  const { markId, marks, ...marking } = useMarking(pass);
  // Считаем только отметки выборки: после «Досмотреть остальное» она другая, и прежние отметки — не случайные
  const counts = { yes: 0, no: 0, skip: 0 };
  for (const h of hits.data ?? []) {
    const own = marks.get(h.id);
    if (own) counts[own.verdict]++;
  }
  return {
    hits: hits.data ?? [],
    markId,
    marks,
    counts,
    loading: ready && (hits.isPending || marking.loading),
    failed: hits.isError || marking.failed,
    retry: () => {
      if (hits.isError) void hits.refetch();
      marking.retry();
    },
  };
}

/** Кадры сработок прогона. */
export function useFrames(passId: string, ids: readonly string[]) {
  const { can } = useSystem();
  return useQuery({
    queryKey: ["passFrames", passId, ids.join()],
    enabled: ids.length > 0 && can("createArchivePassFrameLinks"),
    // Ссылки живут до expiresAt: берём новые раньше срока
    refetchInterval: (q) => {
      const ends = [...(q.state.data?.values() ?? [])].flatMap((f) => (f.expiresAt ? [Date.parse(f.expiresAt)] : []));
      return ends.length ? Math.max(10_000, (Math.min(...ends) - q.state.dataUpdatedAt) * 0.8) : false;
    },
    queryFn: async () => {
      const pages = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
      const read = await Promise.all(pages.map((hitIds) => createArchivePassFrameLinks(passId, { hitIds })));
      return new Map(read.flatMap((r) => r.items).map((f) => [f.hitId, f]));
    },
  }).data;
}

/** Разметка прогона: её создаёт первая отметка или перенос; создал другой инженер — берём его. */
export async function ensureMarking(passId: string, carryFrom?: string): Promise<string> {
  try {
    return (await createArchivePass({ basedOn: passId, ...(carryFrom && { carryFrom }) })).id;
  } catch (e) {
    const id = e instanceof ApiError && e.problem?.field === "basedOn" ? e.problem.params?.["id"] : null;
    if (typeof id === "string") return id;
    throw e;
  }
}
/** Поставить отметку (null — снять) и прочитать список: блок не моргает. */
export function useSaveMark() {
  const { pageMax } = useSystem().limits;
  const client = useQueryClient();
  return async (passId: string, markId: string | undefined, hitId: string, verdict: Verdict | null) => {
    const id = markId ?? (await ensureMarking(passId));
    if (verdict) await putArchivePassVerdict(id, hitId, { verdict });
    else await deleteArchivePassVerdict(id, hitId);
    // Первая отметка создаёт разметку: её список читаем до показа, иначе блок моргнёт и потеряет фокус
    await client.query({ ...verdictsOf(id, pageMax), staleTime: 0 });
    if (!markId) await client.invalidateQueries({ queryKey: [KEY, "human", passId] });
  };
}

/** Что нужно экрану разметки: у одной проверки и у сравнения двух. */
export interface Review {
  hits: readonly ArchivePassHit[];
  rejected: readonly ArchivePassHit[];
  marks: ReadonlyMap<string, { verdict: Verdict }>;
  counts: { yes: number; no: number; skip: number };
  frames: ReadonlyMap<string, ArchivePassFrameLink> | undefined;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  saving: string | null;
  /** Та же отметка второй раз — снять. true — сервер принял */
  mark: (hitId: string, verdict: Verdict) => Promise<boolean>;
}
/** Одна запись отметки за раз; отказ — уведомлением. */
export function useSaving() {
  const problemText = useProblemText();
  const [saving, setSaving] = useState<string | null>(null);
  return {
    saving,
    save: async (hitId: string, work: () => Promise<void>): Promise<boolean> => {
      setSaving(hitId);
      try {
        await work();
        return true;
      } catch (e) {
        toast(problemText(e));
        return false;
      } finally {
        setSaving(null);
      }
    },
  };
}

/** Разметка прогона: выборка, отклонённые, кадры и сама отметка. */
export function useReview(pass: ArchivePass): Review {
  const saveMark = useSaveMark();
  const { saving, save } = useSaving();
  const own = useMarks(pass);
  const { hits, marks, markId } = own;
  const rejected =
    useQuery({
      queryKey: ["passRejected", pass.id, pass.coveredSec],
      enabled: pass.state !== "running" && (pass.counts.rejected ?? 0) > 0,
      queryFn: async () => (await listArchivePassHits(pass.id, { counted: false, limit: SAMPLE })).items,
    }).data ?? [];
  const frames = useFrames(
    pass.id,
    [...hits, ...rejected].map((h) => h.id),
  );
  return {
    ...own,
    rejected,
    frames,
    saving,
    mark: (hitId, verdict) =>
      save(hitId, () => saveMark(pass.id, markId, hitId, marks.get(hitId)?.verdict === verdict ? null : verdict)),
  };
}
