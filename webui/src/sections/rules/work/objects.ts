import { useQuery } from "@tanstack/react-query";
import type { Rule, Unit } from "../../../core/api/gen/contract.schemas";
import type { PlanRow } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsQuery } from "../../../core/units/lists";
import { useNames } from "../../../form/RefField";
import { refOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { useValueText } from "../../../form/useValueText";
import { launchFields, launchLines, limitText } from "../../../form/work/launch";
import { taskKinds } from "../catalog";
import type { Change } from "../changes";
import { allSteps, isScenario, isTask, OUTCOMES } from "../model";
import { useLists } from "../queries";

const NONE: readonly Unit[] = [];

/** Задания системы. known — система объявила такой вид; units: null — ещё не прочитаны. */
export function useTaskUnits(): { known: boolean; units: readonly Unit[] | null } {
  const { kinds, can } = useSystem();
  const own = taskKinds(kinds);
  const known = own.length > 0 && can("listUnits");
  const { data } = useQuery({ ...unitsQuery({ kind: own.join(",") }), enabled: known });
  return { known, units: known ? (data ?? null) : NONE };
}

interface Use {
  ruleId: string;
  name: string;
  /** Сценарий задачи: страницы у него в консоли нет */
  hidden: boolean;
}
/** В каких правилах стоит задание. */
export function useTaskUses(): (uid: string) => Use[] {
  const { all } = useLists();
  const stands = (r: Rule, uid: string) => allSteps(r.steps).some((s) => isTask(s) && s.kind === uid);
  return (uid) => all.filter((r) => stands(r, uid)).map((r) => ({ ruleId: r.id, name: r.name, hidden: isScenario(r) }));
}

const server = (r: PlanRow) => (r.theirs ? r.theirs.value : r.from);
/** Правки полей объекта словами: для плана и отказа сервера. */
export function useRowWords(schema: FieldSchema, rows: readonly PlanRow[]) {
  const t = useT();
  const text = useText();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const at = (path: PlanRow["path"]) =>
    path.slice(1).reduce<FieldSchema>((s, key) => s.properties?.[key] ?? {}, schema);
  const names = useNames(
    rows.filter((r) => refOf(at(r.path))).flatMap((r) => [server(r), r.to].flat().filter((v) => typeof v === "string")),
  );
  const label = (path: PlanRow["path"]) => {
    if (path[0] === "name") return t("card.name");
    const field = at(path);
    const name = path[1] === "timeoutSec" ? t("work.timeout") : fieldText.label(path.at(-1) ?? "", field);
    const group = text(field["x-ui-group"]);
    return group ? `${group}: ${name}` : name;
  };
  const say = (path: PlanRow["path"], v: unknown): string => {
    if (path[1] === "timeoutSec") return limitText(v, t);
    if (path[1] === "outcomes" && Array.isArray(v))
      return OUTCOMES.filter((o) => v.includes(o))
        .map((o) => t(`rules.outcome.${o}`))
        .join(", ");
    const field = at(path);
    const named = (x: unknown) => (typeof x === "string" ? (names.get(x) ?? x) : x);
    return valueText(field, refOf(field) ? (Array.isArray(v) ? v.map(named) : named(v)) : v);
  };
  const changes = rows.flatMap((r): Change[] =>
    r.path[1] === "paramsSchema" && r.path.length === 2
      ? launchLines(server(r), r.to, t).map((x) => ({
          label: x.label,
          before: x.from,
          after: x.to,
        }))
      : [{ label: label(r.path), before: say(r.path, server(r)), after: say(r.path, r.to) }],
  );
  return { label, changes };
}
/** Списки среди параметров, в которых нечего выбрать: с ними план не применить. */
export const emptyChoices = (value: unknown) =>
  launchFields(value).filter((f) => f.type === "choice" && !f.options.length);
