import type { RuleContent, RuleStep, RuleTarget, RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { containsOf } from "../../../form/rules/contains";
import { asFields, solve, type FieldSchema } from "../../../form/schema";
import { eventOf, strayKind, systemKey } from "../catalog";
import { allSteps, hasBranches, isControl, isUnitStep, type SystemStep, type UnitStep } from "../model";
import { isNoLimit, stepEvents } from "../waits";
import { STEPS } from "../stepTable";
import { isBlank, type Tools } from "./tools";

type Values = Readonly<Record<string, unknown>>;

/** Чего из записанного в правиле нет в этой системе: первое такое место. */
export function catalogProblem(c: RuleContent, tools: Tools): string {
  const { t, word, reference: ref, words, kinds } = tools;
  if (!ref) return "";
  const off = (name: string) => t("rules.bad.absent", { name });
  const has = (feature: NonNullable<typeof ref.ruleFeatures>[number]) => !!ref.ruleFeatures?.includes(feature);

  const target = (x: RuleTarget | null | undefined): string => {
    if (x?.fromEvent) return ref.ruleTargets.fromEvent ? "" : off(t("rules.target.fromEvent"));
    const area = x?.include.find((i) => i.area !== undefined && !ref.ruleTargets.areas.includes(i.area));
    return area?.area === undefined ? "" : off(words.area(area.area, area.uid));
  };
  const event = (x: Pick<RuleTrigger, "event" | "kinds">) =>
    eventOf(words.events, x) && strayKind(words.events, x) === undefined ? "" : off(words.event({ ...x, match: {} }));
  const start = () => {
    if (!ref.ruleStarts.includes(c.start)) return off(t(`rules.start.${c.start}`));
    if (c.whenLogic === "any" && c.triggers.length > 1 && !has("whenAny")) return off(t("rules.bad.whenAny"));
    if (c.condLogic === "any" && c.conditions.length > 1 && !has("condAny")) return off(t("rules.bad.condAny"));
    const at = c.start === "schedule" ? c.runAt : null;
    // Интервал в секундах там, где есть только минуты, — ошибка самого интервала (`launchProblem`)
    if (at?.everySec) return has("everySec") || has("every") ? "" : off(t("rules.start.byInterval"));
    return (at?.everyMin || at?.randomShift) && !has("every") ? off(t("rules.start.byInterval")) : "";
  };
  const ranges = () => {
    const all = [
      ...c.triggers,
      ...allSteps(c.steps).flatMap((s) => (isControl(s) && s.control === "waitEvent" ? stepEvents(s) : [])),
    ];
    const values = all.flatMap((x) => Object.values<unknown>(x.match)).filter((v) => isRecord(v));
    if (!has("matchRange") && values.some((v) => "min" in v || "max" in v)) return t("rules.mf.noRange");
    if (!has("matchText") && values.some((v) => containsOf(v) !== null)) return t("rules.mf.noText");
    return !has("matchOutside") && values.some((v) => "outside" in v) ? t("rules.mf.noOutside") : "";
  };
  const condition = (x: RuleContent["conditions"][number]) => {
    // Условие режима устарело: в редакторе его нет
    if (x.kind === "mode") return "";
    return ref.ruleConditions.some((k) => k.kind === x.kind)
      ? target(x.target)
      : off(word(`rules.cond.${x.kind}`, x.kind));
  };
  /** Описание поля действия: null — поля нет, undefined — система о действии молчит */
  const fieldOf = (s: UnitStep | SystemStep, id: string): FieldSchema | null | undefined => {
    if (!isUnitStep(s)) {
      const field = ref.ruleActions.find((a) => systemKey(a) === systemKey(s))?.fields.find((f) => f.id === id);
      return field ? asFields(field.schema) : null;
    }
    const own = [...kinds.values()].flatMap((k) => k.actions?.filter((a) => a.id === s.action && a.ruleAction) ?? []);
    const known = own.filter((a) => a.params).map((a) => solve(asFields(a.params), s.params).properties ?? {});
    return known.length ? (known.map((p) => p[id]).find((p) => p) ?? null) : undefined;
  };
  const action = (s: UnitStep | SystemStep): string => {
    const key = isUnitStep(s) ? s.action : systemKey(s);
    const declared = isUnitStep(s)
      ? words.actions.some((a) => a.id === s.action)
      : ref.ruleActions.some((a) => systemKey(a) === key);
    if (!declared) return off(words.actionHead(s));
    const values: Values = isUnitStep(s) ? s.params : { ...s };
    for (const f of STEPS[key]?.fields ?? []) {
      const v = values[f.id];
      if (isBlank(v)) continue;
      const schema = fieldOf(s, f.id);
      const options = schema?.enum ?? schema?.items?.enum;
      if ((schema === null && f.optional) || (options?.length && !Array.isArray(v) && !options.some((x) => x === v)))
        return off(`${words.actionHead(s)} · ${word(`rules.param.${key}.${f.id}`, word(`rules.param.${f.id}`, f.id))}`);
    }
    return isUnitStep(s) ? target(s.target) : "";
  };
  const step = (s: RuleStep): string => {
    if (!isControl(s)) return action(s);
    const name = t(`rules.ctl.${s.control}`);
    if (!ref.ruleControls.some((k) => k.control === s.control)) return off(name);
    const part = (label: string) => off(`${name} · ${label}`);
    if (isNoLimit(s) && !has("waitNoLimit")) return part(t("rules.noLimit"));
    if (s.control === "after") return hasBranches(s) && !has("afterBranches") ? part(t("rules.after.branches")) : "";
    if (s.control === "waitEvent") {
      if (s.moreEvents?.length && !has("waitAny")) return part(t("rules.wait.many"));
      // Событие ещё не выбрали: об этом скажет проверка шага
      return first(
        stepEvents(s).filter((x) => x.event !== ""),
        event,
      );
    }
    if (s.control !== "check") return "";
    const check = ref.ruleChecks.find((k) => k.what === s.what);
    if (!check) return off(`${name} · ${word(`rules.check.${s.what}`, s.what)}`);
    const extra = Object.entries(s.params ?? {}).find(
      ([id, v]) => !isBlank(v) && !check.fields?.some((f) => f.id === id),
    );
    return extra ? off(`${name} · ${extra[0]}`) : "";
  };
  return (
    start() ||
    ranges() ||
    first(c.triggers, (x) => event(x) || target(x.target)) ||
    first(c.conditions, condition) ||
    first(allSteps(c.steps), step)
  );
}

/** Первое непустое слово проверки по списку. */
export function first<T>(list: readonly T[], check: (x: T) => string): string {
  for (const x of list) {
    const problem = check(x);
    if (problem) return problem;
  }
  return "";
}
