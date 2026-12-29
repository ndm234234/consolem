import type { RuleContent, RuleStep, RuleTarget } from "../../../core/api/gen/contract.schemas";
import { asFields } from "../../../form/schema";
import { actionFields, eventOf, MAIN_VARS, stepCode, systemKey } from "../catalog";
import {
  allSteps,
  branchesOf,
  DEPTH_MAX,
  isControl,
  isEmptyTarget,
  isScenario,
  isUnitStep,
  sourceFits,
  type ControlStep,
  type SystemStep,
  type UnitStep,
} from "../model";
import { fitsWait, isNoLimit, stepEvents } from "../waits";
import { declaredFields, limitError, limitValues } from "../limits";
import { endsOnEvent, isUntil, STEPS, unitFields } from "../stepTable";
import { isJump, isLoop } from "../work/flow";
import { acsRelayNames } from "../acsRelay";
import { isEventRef } from "../editor/eventRef";
import { fieldsProblem } from "./actions";
import { first } from "./catalog";
import { isBlank, targetProblem, within, type Notifier, type Tools } from "./tools";
import { unitParamsProblem } from "./unitParams";
import { loopProblem, taskProblem } from "./work";

type Values = Readonly<Record<string, unknown>>;
type Action = UnitStep | SystemStep;
const LEVELS_MAX = 5;
interface Placed {
  step: RuleStep;
  depth: number;
  /** Проверки, в ветках которых лежит шаг */
  checks: readonly string[];
  /** Внутри повтора сценария */
  inLoop: boolean;
}
const placed = (steps: readonly RuleStep[], depth = 0, checks: readonly string[] = [], inLoop = false): Placed[] =>
  steps.flatMap((step) => {
    const inner = isControl(step) && step.control === "check" ? [...checks, step.what] : checks;
    const branches = branchesOf(step).flatMap(([key, list]) =>
      // После раундов повтора уже нет
      placed(list, depth + 1, inner, inLoop || (isLoop(step) && key === "steps")),
    );
    return [{ step, depth, checks, inLoop }, ...branches];
  });

const keyOf = (s: Action) => (isUnitStep(s) ? s.action : systemKey(s));
const valuesOf = (s: Action): Values => (isUnitStep(s) ? s.params : { ...s });
export const stepName = (s: Action, { word, words, kinds }: Pick<Tools, "word" | "words" | "kinds">) =>
  word(`rules.step.${stepCode(kinds, keyOf(s))}`, words.actionHead(s));

export function stepsProblem(c: RuleContent, self: string | null, tools: Tools): string {
  if (allSteps(c.steps).every((s) => isControl(s) && s.control !== "runWork"))
    return tools.t(isScenario(c) ? "rules.bad.flowEmpty" : "rules.bad.noAction");
  return first(placed(c.steps), (x) => stepProblem(c, x, self, tools));
}
function stepProblem(c: RuleContent, x: Placed, self: string | null, tools: Tools): string {
  const { step, depth, checks, inLoop } = x;
  const deepest = tools.reference?.limits.ruleDepth ?? DEPTH_MAX;
  if (depth > deepest) return tools.t("rules.bad.deep", { n: deepest });
  if (isLoop(step) && inLoop) return tools.t("rules.issue.loop.nested");
  if (isJump(step) && !inLoop) return tools.t("rules.issue.control.outsideLoop");
  return isControl(step) ? controlProblem(c, step, checks, tools) : actionProblem(c, step, self, checks, tools);
}
/** Реле СКУД в «Управлять реле»: сервер отказывает и выключенному правилу */
function relayProblem(s: RuleStep, tools: Tools): string {
  const relays = acsRelayNames(s, tools.words.units, tools.kinds);
  if (!relays || !isUnitStep(s)) return "";
  return tools.t("rules.bad.acsRelay", { name: stepName(s, tools), relays, action: tools.t("rules.step.unit") });
}
export const relaysProblem = (c: RuleContent, tools: Tools) => first(allSteps(c.steps), (s) => relayProblem(s, tools));
/** Что не так с каждым шагом, со вложенными. */
export const problemsByStep = (c: RuleContent, self: string | null, tools: Tools): ReadonlyMap<RuleStep, string> =>
  new Map(placed(c.steps).map((x) => [x.step, stepProblem(c, x, self, tools)]));

/** «Устройство из события», а события от такого устройства нет */
const noSource = (c: RuleContent, target: RuleTarget | null, own: readonly string[], { words }: Tools) =>
  !!target?.fromEvent &&
  // Камера объекта из события: событие «Единица СКУД», а не событие камеры (прототип 177)
  (isEventRef(target)
    ? !(c.start === "event" && c.triggers.some((x) => x.event === "unit"))
    : !sourceFits(c, own, words.eventKinds));
const hasEnd = (c: RuleContent, { words }: Tools) =>
  c.start === "event" && c.triggers.some((x) => eventOf(words.events, x)?.event.ends);

/** Первая подстановка {имя}, которой здесь нет */
function unknownVar(value: unknown, checks: readonly string[], { reference }: Tools): string | undefined {
  const vars = reference?.templateVars;
  if (!vars || typeof value !== "string") return undefined;
  const known = (name: string) =>
    MAIN_VARS.test(name) ||
    vars.some((v) => v.name === name && (!v.checks || v.checks.some((x) => checks.includes(x))));
  return [...value.matchAll(/\{([^{}]+)\}/g)].flatMap((m) => m[1] ?? []).find((x) => !known(x.split("@")[0] ?? ""));
}

function controlProblem(c: RuleContent, s: ControlStep, checks: readonly string[], tools: Tools): string {
  const { t, words, roles } = tools;
  const name = t(`rules.ctl.${s.control}`);
  // Пока роли не прочитаны, судить не о чем
  const isRole = (id: string | null) => (roles.length ? roles.some((r) => r.id === id) : id !== null);
  switch (s.control) {
    case "waitEvent": {
      const problem = first(stepEvents(s), (x) =>
        x.event
          ? targetProblem(tools, name, x.target, words.eventKinds(x)) || words.fields.problem(x)
          : t("rules.bad.waitNoEvent"),
      );
      if (problem) return problem;
      break;
    }
    case "ask": {
      if (!s.text.trim()) return t("rules.bad.text", { name });
      const unknown = unknownVar(s.text, checks, tools);
      if (unknown !== undefined) return t("rules.bad.var", { var: unknown, name });
      if (!isRole(s.roleId)) return t("rules.bad.role", { name });
      break;
    }
    case "escalate":
      if (!s.levels.length) return t("rules.bad.noLevels", { name });
      if (s.levels.length > LEVELS_MAX) return t("rules.bad.levels", { name, max: LEVELS_MAX });
      if (s.levels.some((l) => !isRole(l.roleId))) return t("rules.bad.levelRole", { name });
      if (s.levels.slice(0, -1).some((l) => !within(l.waitMin, 1, 120))) return t("rules.bad.wait", { name });
      return s.stop === "reset" && !hasEnd(c, tools) ? t("rules.bad.noEnd", { name }) : "";
    case "runWork":
      return taskProblem(c, s, tools);
    case "loop":
      return loopProblem(s, tools);
    case "check":
      return checkProblem(c, s, name, tools);
  }
  return "sec" in s && !isNoLimit(s) && !fitsWait(s.sec) ? t("rules.bad.waitSec", { name }) : "";
}
function checkProblem(
  c: RuleContent,
  s: Extract<ControlStep, { control: "check" }>,
  name: string,
  tools: Tools,
): string {
  const { t, text, words, reference } = tools;
  const own = words.checkKinds(s.what);
  if (isEmptyTarget(s.target)) return t("rules.bad.unit", { name });
  if (noSource(c, s.target, own, tools)) return t("rules.bad.source", { name });
  const check = reference?.ruleChecks.find((x) => x.what === s.what);
  const problem = targetProblem(tools, name, s.target, own);
  if (problem) return problem;
  if (check?.depth && !within(s.depthSec, 1, 86_400)) return t("rules.bad.depth", { name });
  return first(check?.fields ?? [], (f) => {
    const v = s.params?.[f.id];
    const schema = asFields(f.schema);
    if (isBlank(v)) return f.optional ? "" : t("rules.bad.param", { name, field: text(schema["x-label"]) || f.id });
    const ref = schema["x-ref"];
    if (!ref || typeof v !== "string" || !words.missing.has(v)) return "";
    return t(ref.implements?.includes("vms.archive/1") ? "rules.bad.archiveGone" : "rules.bad.objectGone", { name });
  });
}

/** Подпись первого незаполненного поля */
function emptyField(s: Action, { kinds, reference, text, word, words }: Tools): string {
  const key = keyOf(s);
  const values = valuesOf(s);
  const known = STEPS[key];
  const missed = known?.fields.find((f) => !f.optional && (f.on?.(values) ?? true) && isBlank(values[f.id]))?.id;
  if (missed !== undefined) return word(`rules.param.${key}.${missed}`, word(`rules.param.${missed}`, missed));
  if (isUnitStep(s)) {
    // Таблица знает не всё: система может требовать и поле, которое здесь необязательно
    const { fields, required } = actionFields(kinds, s.action, words.targetKind(s.target), values);
    const id = required.find((x) => isBlank(values[x]));
    if (id === undefined) return "";
    const label = fields.find(([x]) => x === id)?.[1]["x-label"];
    const own = label ? text(label) : id;
    return known ? word(`rules.param.${key}.${id}`, word(`rules.param.${id}`, own)) : own;
  }
  if (known) return "";
  const declared = reference?.ruleActions.find((a) => systemKey(a) === key);
  return declared?.fields.find((f) => !f.optional && isBlank(values[f.id]))?.id ?? "";
}
/** Первое число вне пределов, которые объявила система */
function rangeProblem(s: Action, name: string, { t, text, word, kinds, reference, words }: Tools): string {
  const key = keyOf(s);
  const values = valuesOf(s);
  const fields = declaredFields(kinds, reference, s, isUnitStep(s) ? words.targetKind(s.target) : undefined);
  return first(fields, ([id, schema]) => {
    const code = limitError(schema, values[id]);
    if (!code) return "";
    const own = text(schema["x-label"]) || id;
    const field = word(`rules.param.${key}.${id}`, word(`rules.param.${id}`, own));
    return t(`rules.bad.${code}`, { name, field, ...limitValues(schema) });
  });
}
/** «Забрать записи из другого хранилища»: свой редактор — свои слова */
function copyProblem({ params, target }: UnitStep, name: string, { t }: Tools): string {
  if (!params["sourceId"]) return t("rules.bad.copyFrom", { name });
  if (isEmptyTarget(target)) return t("rules.bad.copyTo", { name });
  const cameras = params["cameraIds"];
  return Array.isArray(cameras) && !cameras.length ? t("rules.bad.copyCameras", { name }) : "";
}
/** События конца. У записи и экспорта событие без объекта ждут от камеры шага, у звука такой камеры нет: `own` — false */
function endsProblem(p: Values, required: boolean, { t, text, words }: Tools, own = true): string {
  const ends = (Array.isArray(p["endEvents"]) ? p["endEvents"] : []) as { event: string; deviceId?: string }[];
  if (required && !ends.length) return t("rules.bad.ends");
  return first(ends, (e) => {
    const option = eventOf(words.events, e);
    // Камеры у такого события не бывает: «камера шага» ему не подходит
    return option && !e.deviceId && !(own && option.kinds.some((k) => words.noun([k]) === "camera"))
      ? t("rules.bad.endObject", { event: text(option.event.label) })
      : "";
  });
}
/** Экспорт до расписания или до события: сервер без них правило не включит */
function exportProblem({ params: p }: UnitStep, name: string, tools: Tools): string {
  if (p["until"] === "endEvent") return endsProblem(p, true, tools);
  const lost = p["until"] === "schedule" && !tools.schedules.some((s) => s.id === p["scheduleId"]);
  return lost ? tools.t("rules.bad.field", { name, field: tools.t("rules.cond.time") }) : "";
}
function recordProblem(c: RuleContent, { params: p }: UnitStep, name: string, tools: Tools): string {
  const { t } = tools;
  const { duration, minutes } = p;
  const ends = isUntil(duration) ? endsProblem(p, duration === "endEvent", tools) : "";
  if (ends) return ends;
  if ((duration === "min" || duration === "minOrEvent") && !(Number(minutes) > 0))
    return t("rules.bad.minutes", { name });
  return duration === "event" && !hasEnd(c, tools) ? t("rules.bad.recordEnd") : "";
}
/** Объект в поле действия, которого больше нет: оповещатель, агент экспорта, камера или архив вложения, динамик */
function goneProblem(s: Action, name: string, { t, text, word, kinds, reference, words }: Tools): string {
  const key = keyOf(s);
  const values = valuesOf(s);
  const fields = declaredFields(kinds, reference, s, isUnitStep(s) ? words.targetKind(s.target) : undefined);
  return first(unitFields(key, values), (id) => {
    const value = values[id];
    if (typeof value !== "string" || !words.gone(value)) return "";
    const own = text(fields.find(([x]) => x === id)?.[1]["x-label"]) || id;
    return t("rules.bad.fieldGone", { name, field: word(`rules.param.${key}.${id}`, word(`rules.param.${id}`, own)) });
  });
}
/** Поля с подстановками: у известных консоли действий — из таблицы, у остальных — по описанию команды */
function templateFields(s: Action, { kinds, reference, words }: Tools): string[] {
  const known = STEPS[keyOf(s)];
  if (known) return known.fields.filter((f) => f.type === "template").map((f) => f.id);
  const fields = declaredFields(kinds, reference, s, isUnitStep(s) ? words.targetKind(s.target) : undefined);
  return fields.filter(([, schema]) => schema["x-template"]).map(([id]) => id);
}
function actionProblem(
  c: RuleContent,
  s: Action,
  self: string | null,
  checks: readonly string[],
  tools: Tools,
): string {
  const { t, words } = tools;
  const name = stepName(s, tools);
  const relay = relayProblem(s, tools);
  if (relay) return relay;
  const copy = isUnitStep(s) && s.action === "replicateFrom" ? copyProblem(s, name, tools) : "";
  if (copy) return copy;
  if (isUnitStep(s) && isEmptyTarget(s.target)) return t("rules.bad.unit", { name });
  const field = emptyField(s, tools);
  if (field) return t("rules.bad.field", { name, field });
  const fields = declaredFields(
    tools.kinds,
    tools.reference,
    s,
    isUnitStep(s) ? tools.words.targetKind(s.target) : undefined,
  );
  const own = fieldsProblem(keyOf(s), valuesOf(s), name, tools, (id) => fields.some(([x]) => x === id));
  if (own) return own;
  const range = rangeProblem(s, name, tools);
  if (range) return range;
  const gone = goneProblem(s, name, tools);
  if (gone) return gone;
  const problem = isUnitStep(s) ? unitProblem(c, s, name, tools) : systemProblem(s, self, tools);
  if (problem) return problem;
  return first(templateFields(s, tools), (id) => {
    const unknown = unknownVar(valuesOf(s)[id], checks, tools);
    return unknown === undefined ? "" : t("rules.bad.var", { var: unknown, name: words.actionHead(s) });
  });
}
function unitProblem(c: RuleContent, s: UnitStep, name: string, tools: Tools): string {
  const { t, words } = tools;
  const { params: p } = s;
  const own = words.actionKinds(s.action);
  const problem = targetProblem(tools, name, s.target, own);
  if (problem) return problem;
  if (noSource(c, s.target, own, tools)) return t("rules.bad.source", { name });
  if (s.action === "unit") return unitParamsProblem(c, s, name, tools);
  if (s.action === "record") return recordProblem(c, s, name, tools);
  if (s.action === "play" && endsOnEvent(p["until"])) return endsProblem(p, true, tools, false);
  if (s.action === "export") return exportProblem(s, name, tools);
  if (s.action === "scan" && !Number(p["beforeSec"] ?? 60) && !Number(p["afterSec"] ?? 60))
    return t("rules.bad.scan", { name });
  return "";
}
const VIA: Readonly<Record<string, Notifier>> = { "ntf.email": "email", "ntf.sms": "sms" };
function systemProblem(s: SystemStep, self: string | null, { t, notifiers, rules, words }: Tools): string {
  const key = systemKey(s);
  const via = VIA[key];
  const own = via && notifiers[via];
  if (own && !(s.notifier ? own.includes(s.notifier) : own.length))
    return t("rules.bad.notifier", { name: words.actionHead(s) });
  if (key !== "rule.runrule") return "";
  if (s.ruleId === self) return t("rules.issue.chain.self");
  const run = rules.find((r) => r.id === s.ruleId);
  if (!run) return t("rules.bad.runGone");
  if (isScenario(run)) return t("rules.issue.chain.work");
  return run.allowChain ? "" : t("rules.bad.chain", { name: run.name });
}
