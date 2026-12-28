import type { NewWorkKind } from "../../../core/nav/rulesPage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { getUnit, patchUnit, validateUnits } from "../../../core/api/gen/contract";
import type { ProblemError, Rule, Unit, UnitPatch } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { ifMatch } from "../../../core/api/request";
import { plan, pointerPath, same, toPatch, type PlanRow } from "../../../core/draft/draft";
import { dropEdits, setErrors, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useText } from "../../../core/i18n/useText";
import { hasAbility, isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { hasWork } from "../../../core/kinds/work";
import { flowOf, scenarioKinds } from "../../../core/rules";
import { unitsQuery } from "../../../core/units/lists";
import { unitKey, unitQuery } from "../../../core/units/queries";
import { useFieldError } from "../../../form/errorText";
import { useNames } from "../../../form/RefField";
import { asFields, refOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { useValueText } from "../../../form/useValueText";
import { launchFields, launchLines, limitText } from "../../../form/work/launch";
import { toast } from "../../../ui/toasts";
import { kindsWith } from "../catalog";
import type { Change } from "../changes";
import { allSteps, isScenario } from "../model";
import { useLists } from "../queries";
import { isTask, OUTCOMES } from "./flow";

const NONE: readonly Unit[] = [];

interface UnitsOf {
  units: readonly Unit[] | null;
  failed: boolean;
  /** Первый ответ уже был, хотя бы отказ */
  asked: boolean;
}
export const PROFILE = { scenario: "core.task/1", task: "core.step/1" } as const;
const WORK: readonly string[] = Object.values(PROFILE);
/**
 * Объекты профиля. units: null — ещё не прочитаны, failed — и не прочитались. Нет такого вида — пусто. Задания и
 * сценарии система объявляет вместе: нет одного из видов — пусты оба. Другие профили (скрипты) от них не зависят.
 */
export function useUnitsOf(profile: string, enabled = true): UnitsOf {
  const { kinds, can } = useSystem();
  const shown = !WORK.includes(profile) || hasWork({ kinds });
  const own = (shown && kindsWith(kinds, [profile])) || [];
  const known = own.length > 0 && can("listUnits");
  const { data, isError, isFetched } = useQuery({ ...unitsQuery({ kind: own.join(",") }), enabled: known && enabled });
  return { units: known ? (data ?? null) : NONE, failed: isError, asked: isFetched };
}
export const useTaskUnits = () => useUnitsOf("core.step/1");

/** Сценарий — объект (core.task/1) и правило с его ходом. Открывают его по правилу, а без хода — по объекту. */
export function useScenarios() {
  const { units, failed } = useUnitsOf("core.task/1");
  const { rules } = useLists();
  return useMemo(() => {
    const byRule = new Map<string, Unit>();
    const alone: Unit[] = [];
    for (const u of units ?? []) {
      const id = flowOf(u);
      // Ход один на двоих: страница правила — у первого, второй открывают по объекту
      if (!byRule.has(id) && rules.some((r) => r.id === id)) byRule.set(id, u);
      else alone.push(u);
    }
    return {
      units,
      failed,
      alone,
      /** Объект сценария, чей ход в этом правиле */
      of: (ruleId: string) => byRule.get(ruleId),
      /** Правило с ходом сценария */
      flow: (unit: Unit) => rules.find((r) => r.id === flowOf(unit)),
    };
  }, [units, failed, rules]);
}

/** Можно ли удалить правило: сценарий уходит вместе с объектом, и вид объекта должен это разрешать. */
export function useDeletable(enabled = true): (rule: Pick<Rule, "id" | "start">) => boolean {
  const system = useSystem();
  const { units } = useUnitsOf(PROFILE.scenario, enabled);
  // Объекты не прочитаны — судим по видам: запрещает хоть один — не обещаем
  const all = scenarioKinds(system).every((kind) => hasAbility(system, kind, "delete"));
  return (rule) =>
    !isScenario(rule) ||
    all ||
    (units?.every((u) => flowOf(u) !== rule.id || hasAbility(system, u.kind, "delete")) ?? false);
}

interface Use {
  ruleId: string;
  name: string;
}
/** В каких сценариях и правилах стоит задание. */
export function useTaskUses(): (uid: string) => Use[] {
  const { rules } = useLists();
  const stands = (r: Rule, uid: string) => allSteps(r.steps).some((s) => isTask(s) && s.kind === uid);
  return (uid) => rules.filter((r) => stands(r, uid)).map((r) => ({ ruleId: r.id, name: r.name }));
}

const NO_ROWS: readonly PlanRow[] = [];
/** Проверенный план объекта; unit нет — правок у объекта нет */
interface Ready {
  unit?: Unit;
  rows: readonly PlanRow[];
}
const server = (r: PlanRow) => (r.theirs ? r.theirs.value : r.from);
/** Правки полей объекта словами: для плана и отказа сервера. */
export function useRowWords(schema: FieldSchema, rows: readonly PlanRow[], what: NewWorkKind = "scenario") {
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
      ? launchLines(server(r), r.to, t, what === "task" ? "work.paramOne" : "work.launch.one").map((x) => ({
          label: x.label,
          before: x.from,
          after: x.to,
        }))
      : [{ label: label(r.path), before: say(r.path, server(r)), after: say(r.path, r.to) }],
  );
  return { label, changes };
}
/** Списки среди полей запуска, в которых нечего выбрать: с ними план не применить. */
export const emptyChoices = (value: unknown) =>
  launchFields(value).filter((f) => f.type === "choice" && !f.options.length);

/** Правки объекта сценария: словами — для плана, запись — вместе с ходом. */
export function useObjectEdits(listed: Unit | undefined) {
  const t = useT();
  const client = useQueryClient();
  const { kinds, can } = useSystem();
  const problemText = useProblemText();
  const errorText = useFieldError();
  const uid = listed?.uid ?? "";
  // Список перечитывается позже объекта: поле на миг показало бы прежнее
  const unit = useQuery({ ...unitQuery(uid), enabled: uid !== "" }).data ?? listed;
  const draft = useDrafts((s) => s.drafts[uid]);
  const rows = unit && draft ? plan(draft, unit) : NO_ROWS;
  const { label, changes } = useRowWords(
    useMemo(() => asFields(unit && kinds.get(unit.kind)?.schema), [unit, kinds]),
    rows,
  );
  const launch = rows.find((r) => r.path[1] === "paramsSchema");
  const named = draft?.edits.find((e) => e.path[0] === "name");
  /** Отказ сервера — у поля и словами */
  const refuse = (errors: readonly ProblemError[]) => {
    setErrors(uid, errors);
    const first = errors.find((e) => e.field) ?? errors[0];
    if (!first) return "";
    const why = errorText(first);
    return first.field ? t("plan.invalidAt", { field: label(pointerPath(first.field)), why }) : why;
  };
  const write = async (to: Unit, patch: UnitPatch) => {
    const saved = await patchUnit(to.uid, patch, undefined, ifMatch(to.version));
    client.setQueryData(unitKey(to.uid), saved);
    return saved;
  };
  const fresh = () => Promise.all([["units"], unitKey(uid)].map((queryKey) => client.invalidateQueries({ queryKey })));
  return {
    unit,
    rows,
    changes,
    /** Имя на экране: одно на объект и на правило с ходом */
    name: typeof named?.value === "string" ? named.value : (unit?.name ?? ""),
    renamed: named !== undefined,
    /** С этим план не применить, даже выключенным */
    blocks: launch ? emptyChoices(launch.to).map((f) => t("work.launch.noOptions", { name: f.title || f.code })) : [],
    /** Имя можно менять: система умеет, вид разрешает */
    canRename:
      unit !== undefined &&
      can("patchUnit") &&
      !!kinds.get(unit.kind)?.capabilities?.includes("rename") &&
      isWritable(unit, "name"),
    /** Свежий объект и правки к нему, если сервер их примет: спросить до записи хода, чтобы не сохранить половину.
     * null — применять нельзя, причину сказали */
    check: async (): Promise<Ready | null> => {
      if (!unit || !draft || !rows.length) return { rows: NO_ROWS };
      try {
        const now = await getUnit(uid);
        client.setQueryData(unitKey(uid), now);
        const ready = plan(draft, now);
        if (!same(ready, rows)) {
          toast(t("work.changedElsewhere", { name: now.name }));
          return null;
        }
        if (can("validateUnits")) {
          const { items } = await validateUnits({ items: [{ uid, patch: toPatch(ready) }] });
          const [bad] = items.filter((x) => !x.ok);
          if (bad) {
            toast(refuse(bad.errors ?? []) || t("plan.invalid"));
            return null;
          }
        }
        return { unit: now, rows: ready };
      } catch (e) {
        toast(problemText(e));
        return null;
      }
    },
    /** Записать. Вернёт, как отменить, или почему не записалось */
    save: async (ready: Ready): Promise<{ undo: () => Promise<unknown> } | { why: string }> => {
      const { unit: to, rows: sent } = ready;
      if (!to || !sent.length) return { undo: () => Promise.resolve() };
      try {
        const saved = await write(to, toPatch(sent));
        dropEdits(uid);
        const back = sent.map((r) => ({ path: r.path, from: r.to, to: server(r) }));
        return {
          undo: async () => {
            try {
              return await write(saved, toPatch(back));
            } finally {
              await fresh();
            }
          },
        };
      } catch (e) {
        const problem = e instanceof ApiError ? e.problem : null;
        return { why: (problem?.errors?.length && refuse(problem.errors)) || problemText(e) };
      } finally {
        await fresh();
      }
    },
  };
}
export type ObjectEdits = ReturnType<typeof useObjectEdits>;
