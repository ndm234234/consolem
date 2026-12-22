import { useIntl } from "react-intl";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { LEVELS, type Conditions, type Level } from "./conditions";
import { useFacets, useKinds, useObjects, usePage } from "./queries";
import { useJournal } from "./state";
import { useTime } from "./useTime";

const isLevel = (v: string | undefined): v is Level => LEVELS.some((l) => l === v);
/** Группа записи; бэкенд без групп — по категории. */
export const levelOf = ({ level, category }: JournalEvent): Level => (isLevel(level) ? level : category);

/** Подписи значений: вид события, объект, автор. */
export function useNamesOf(objects: ReturnType<typeof useObjects>) {
  const t = useT();
  const text = useText();
  const intl = useIntl();
  const system = useSystem();
  const kinds = useKinds();
  const { timeZone } = useTime();
  // Число, а не «вчера»: имя поиска читают и завтра
  const moment = (ms: number) =>
    intl.formatDate(ms, { timeZone, dateStyle: "short", timeStyle: "short", hourCycle: "h23" });
  const object = (uid: string) => objects.get(uid)?.name ?? (objects.loading ? "…" : t("log.deleted"));
  const kind = (id: string) => text(kinds?.get(id)?.label) || id;
  // Действия оборудования и расписаний сервер подписывает словом, а не логином
  const isSystem = (actor: string) => `log.actor.${actor}` in intl.messages;
  const actor = (a: string) => (isSystem(a) ? intl.formatMessage({ id: `log.actor.${a}` }) : a);
  const level = (l: Level) => t(`log.level.${l}`);
  const is = (profile: string) => (uid: string) => isOf(system, objects.get(uid)?.kind ?? "", profile);
  const isCamera = is("vms.camera/1");
  const isServer = is("vms.server/1");
  const type = (uid: string) => t(isCamera(uid) ? "log.camera" : isServer(uid) ? "log.server" : "log.object");
  return {
    object,
    kind,
    isSystem,
    actor,
    level,
    type,
    isCamera,
    isServer,
    unit: objects.get,
    kindLevel: (id: string): Level => kinds?.get(id)?.level ?? "info",
    title: (e: JournalEvent) => (e.kind ? kind(e.kind) : level(levelOf(e))),
    /** Имя поиска по условиям; пусто — условий нет */
    search: (c: Conditions) => {
      const parts = [
        ...(c.place ? [object(c.place.id)] : []),
        ...c.only.deviceId.map(object),
        ...c.not.deviceId.map((x) => t("log.without", { x: object(x) })),
        ...c.only.actor.map(actor),
        ...c.not.actor.map((x) => t("log.except", { x: actor(x) })),
        ...c.only.kind.map(kind),
        ...c.not.kind.map((x) => t("log.without", { x: kind(x) })),
        ...c.levels.map(level),
        ...c.texts.map((x) => t("log.quoted", { x })),
      ];
      const when = c.span ? `${moment(c.span.from)} – ${moment(c.span.to)}` : t(`log.range.${c.range}`);
      return parts.length ? `${parts.join(", ")} · ${when}` : c.span ? when : "";
    },
  };
}
export type Names = ReturnType<typeof useNamesOf>;

const FACET_NAMES = 60;
/** Подписи всего, что видно: строки, условия и первые объекты панели слева. */
export function useNames(): Names {
  const page = usePage().data;
  const counts = useFacets()?.counts.deviceId;
  const { only, not, place } = useJournal((s) => s.conditions);
  const top = [...(counts ?? [])].sort((a, b) => b[1] - a[1]).slice(0, FACET_NAMES);
  return useNamesOf(
    useObjects([
      ...(page?.items.flatMap((e) => e.deviceId ?? []) ?? []),
      ...top.map(([uid]) => uid),
      ...only.deviceId,
      ...not.deviceId,
      ...(place ? [place.id] : []),
    ]),
  );
}
