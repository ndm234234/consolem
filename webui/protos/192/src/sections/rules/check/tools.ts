import type {
  Reference,
  RoleRow,
  Rule,
  RuleTarget,
  Schedule,
  DayGroup,
  UnitKind,
} from "../../../core/api/gen/contract.schemas";
import type { useT } from "../../../core/i18n/I18n";
import type { useText } from "../../../core/i18n/useText";
import type { useWord } from "../../../core/i18n/useWord";
import type { RuleWords } from "../words";
import { isEmptyTarget } from "../model";
import type { Tasks } from "../work/tasks";
import { isGroup } from "../targetWords";

/** Вид оповещателя, через который уходит действие */
export type Notifier = "email" | "sms";
/** Что проверка знает о правиле и системе. */
export interface Tools {
  t: ReturnType<typeof useT>;
  text: ReturnType<typeof useText>;
  word: ReturnType<typeof useWord>;
  kinds: ReadonlyMap<string, UnitKind>;
  reference: Reference | undefined;
  rules: readonly Rule[];
  schedules: readonly Schedule[];
  groups: readonly DayGroup[];
  roles: readonly RoleRow[];
  /** Домен сервера правила */
  serverDomain: (uid: string) => string | undefined;
  /** Оповещатели по видам (email, sms); null — ещё не прочитаны или система такого вида не знает */
  notifiers: Readonly<Record<Notifier, readonly string[] | null>>;
  /** Задания сценариев; null — ещё не прочитаны */
  tasks: Tasks | null;
  words: Pick<
    RuleWords,
    | "actionHead"
    | "actionKinds"
    | "actions"
    | "area"
    | "checkKinds"
    | "conditionKinds"
    | "devices"
    | "event"
    | "eventKinds"
    | "events"
    | "gone"
    | "inside"
    | "missing"
    | "noun"
    | "targetKind"
    | "units"
  > & { fields: Pick<RuleWords["fields"], "problem"> };
}

export const within = (v: unknown, min: number, max: number) => Number(v) >= min && Number(v) <= max;
export const isBlank = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);

/** Группа целей, под которую сейчас не подходит ни одно устройство. Что ещё не прочитано — не пусто. */
function isEmptyArea({ words }: Tools, x: RuleTarget, kinds: readonly string[]): boolean {
  if (!isGroup(x) || x.gone.length) return false;
  const read = x.include.every((i) => words.units.has(i.uid) && (!i.area || words.inside(i.area, i.uid, kinds)));
  return read && !words.devices(x, kinds).length;
}
/** Что не так с целью пункта. */
export function targetProblem(tools: Tools, name: string, x: RuleTarget | null | undefined, kinds: readonly string[]) {
  if (!x || isEmptyTarget(x)) return tools.t("rules.bad.unit", { name });
  return isEmptyArea(tools, x, kinds) ? tools.t("rules.bad.area", { name }) : "";
}
