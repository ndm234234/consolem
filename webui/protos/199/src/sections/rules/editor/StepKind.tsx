import { useMemo, type Ref } from "react";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useWord } from "../../../core/i18n/useWord";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { asFields } from "../../../form/schema";
import {
  actionOptions,
  eventOptions,
  firstEvent,
  newControl,
  newSystemStep,
  newTrigger,
  newUnitStep,
  systemKey,
} from "../catalog";
import { DEPTH_MAX, hasBranches, isControl, isUnitStep } from "../model";
import { useReference, useRoles } from "../queries";
import { STEP_GROUPS, STEPS } from "../stepTable";
import { isTask } from "../work/flow";
import { runsTasks } from "../work/runs";
import { runTask, useTasks, type Task } from "../work/tasks";
import type { RuleWords } from "../words";
import { GroupedSelect } from "./GroupedSelect";
import { templatesOf } from "./unitSpec";
import { useAcsSystems } from "./useTemplates";

export interface StepOption {
  id: string;
  label: string;
  group: string;
  make: () => RuleStep | null;
  /** Над чем команда */
  kinds?: readonly string[];
  /** Слова поиска, которых нет в подписи: «почта» находит «Отправить письмо» */
  alias?: string;
}
// Слова поиска действия, которых нет в его имени (1d11cd74). Ключ — код действия без источника
type FindWord =
  | "mail"
  | "eMail"
  | "email"
  | "notice"
  | "phone"
  | "axxonNet"
  | "telegram"
  | "http"
  | "webhook"
  | "record"
  | "copying"
  | "copy"
  | "sms"
  | "voice"
  | "output"
  | "siren"
  | "mic"
  | "tour"
  | "route";
const FIND_WORDS: Readonly<Record<string, readonly FindWord[]>> = {
  email: ["mail", "eMail", "email"],
  push: ["notice", "phone", "axxonNet"],
  sms: ["sms", "phone"],
  // Голосовое оповещение Axxon One: файл на динамике или микрофон оператора
  play: ["voice", "notice", "siren", "mic"],
  "ptz.tour": ["tour", "route"],
  voice: ["voice", "notice"],
  tg: ["telegram"],
  http: ["http", "webhook"],
  record: ["record"],
  replicate: ["copying", "copy"],
  output: ["output"],
};
const stringsOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
/** Пункты заданий: одни и те же в правиле и в сценарии, разная только подпись */
export const taskOptions = (
  tasks: Iterable<Task>,
  group: string,
  label: (task: Task) => string = (task) => task.name,
): StepOption[] =>
  [...tasks].map((task) => ({
    id: `w:${task.uid}`,
    label: label(task),
    group,
    alias: task.code,
    make: () => runTask(task),
  }));

/** Ход сценария: его список добавляет эти пункты сам (work/). Задания для правила — ниже, taskOptions */
const SCENARIO: readonly string[] = ["runWork", "loop", "continue", "break"];
const KNOWN = Object.keys(STEPS);
const keyOf = (o: StepOption) => o.id.slice(2);
/** Место пункта в списке: известные — в порядке консоли, потом команды видов */
function place(o: StepOption): number {
  const at = KNOWN.indexOf(keyOf(o));
  const group = STEPS[keyOf(o)]?.group;
  return at < 0 || !group ? STEP_GROUPS.length * 100 : STEP_GROUPS.indexOf(group) * 100 + at;
}

/** Что умеет шаг: команды объектов из описаний видов, действия системы и ход выполнения из справочника. */
export function useStepOptions(content: RuleContent, depth: number): StepOption[] {
  const t = useT();
  const text = useText();
  const word = useWord();
  const { kinds } = useSystem();
  const reference = useReference();
  const roles = useRoles();
  const { triggers, start } = content;
  // Система не запускает задания из такого правила — пунктов нет
  const tasks = useTasks(start !== "work" && runsTasks(reference, start));
  // Команды, которые объявили системы СКУД, охраны и АСУ ТП: поиск находит «Команду единицы» и по их подписям (прототип 177)
  const systems = useAcsSystems();
  const operations = [
    ...new Set(
      systems.flatMap((u) => [
        ...stringsOf(u.properties["operations"]),
        ...templatesOf(u.properties["unitOptions"]).flatMap((x) => x.operations),
      ]),
    ),
  ]
    .map((x) => word(`unit.op.${x}`, x))
    .join("|");
  return useMemo(() => {
    const alias = (action: string) => (FIND_WORDS[action] ?? []).map((w) => t(`rules.findAct.${w}`)).join("|");
    const event = firstEvent(eventOptions(kinds));
    const roleNamed = (name: string) => roles.find((r) => r.name === name)?.id;
    const ask = {
      text: t("rules.ask.start"),
      roles: [roleNamed(t("rules.ask.guard")), roleNamed(t("rules.ask.chief"))],
    };
    const system = (reference?.ruleActions ?? []).map((a): StepOption => {
      const key = systemKey(a);
      const known = STEPS[key];
      // Что покажет экран оператора: «карта» находит «Команда экрану оператора»
      const views = asFields(a.fields.find((f) => f.id === "view")?.schema ?? {}).enum ?? [];
      return {
        id: `s:${key}`,
        label: word(`rules.step.${key}`, word(`rules.do.${key}`, key)),
        group: known ? t(`rules.stepg.${known.group}`) : word(`rules.source.${a.source}`, a.source),
        make: () => newSystemStep(a),
        alias: [
          alias(a.action),
          key === "journal.write" ? t("rules.journal.find") : "",
          ...views.map((v) => word(`rules.value.view.${String(v)}`, word(`rules.value.${String(v)}`, ""))),
        ]
          .filter(Boolean)
          .join("|"),
      };
    });
    const units = actionOptions(kinds).map((o): StepOption => ({
      id: `u:${o.id}`,
      // Как в старой консоли: подпись первого вида («Включить»), а не все через «/»
      label: text(o.labels[0]),
      group: text(o.group),
      make: () => newUnitStep(o, triggers, kinds),
      kinds: o.kinds,
      alias: [alias(o.id), o.id === "unit" ? t("rules.unit.find") : "", o.id === "unit" ? operations : ""]
        .filter(Boolean)
        .join("|"),
    }));
    const controls = (reference?.ruleControls ?? [])
      .filter((c) => !SCENARIO.includes(c.control))
      .filter(
        (c) =>
          !c.branches.length ||
          (depth < (reference?.limits.ruleDepth ?? DEPTH_MAX) && (c.control !== "waitEvent" || event)),
      )
      .map((c): StepOption => ({
        id: `c:${c.control}`,
        label: word(`rules.ctl.${c.control}`, c.control),
        group: t("rules.ctl"),
        make: () =>
          newControl(
            c.control,
            event ? newTrigger(event) : { source: "unit", event: "", target: null, match: {} },
            reference?.ruleChecks ?? [],
            ask,
            reference?.ruleFeatures?.includes("afterBranches") === true &&
              depth < (reference.limits.ruleDepth ?? DEPTH_MAX),
          ),
      }));
    const runs =
      start !== "work" && runsTasks(reference, start)
        ? taskOptions(tasks?.values() ?? [], t("rules.work.tasks"), ({ name }) => t("rules.ctl.runWorkText", { name }))
        : [];
    return [...[...units, ...system].sort((a, b) => place(a) - place(b)), ...runs, ...controls];
  }, [kinds, reference, roles, triggers, start, tasks, depth, t, text, word, operations]);
}

export const optionId = (s: RuleStep) =>
  isControl(s)
    ? s.control === "runWork"
      ? `w:${s.kind}`
      : `c:${s.control}`
    : isUnitStep(s)
      ? `u:${s.action}`
      : `s:${systemKey(s)}`;

/** Другой пункт на том же месте: устройства прежнего остаются, если подходят новому, у задания — срок */
export const keepTarget = (
  made: RuleStep,
  step: RuleStep,
  words: RuleWords,
  kinds: readonly string[] = [],
): RuleStep =>
  isUnitStep(made) && isUnitStep(step) && words.suits(step.target, kinds)
    ? { ...made, target: step.target }
    : isTask(made) && isTask(step) && step.timeoutSec !== undefined
      ? { ...made, timeoutSec: step.timeoutSec }
      : made;

interface Props {
  label: string;
  step: RuleStep;
  words: RuleWords;
  options: readonly StepOption[];
  ref?: Ref<HTMLSelectElement> | undefined;
  /** keeps — ветки прежнего шага остались */
  onChange: (step: RuleStep, keeps: boolean) => void;
}
export function StepKind({ label, step, words, options, ref, onChange }: Props) {
  const t = useT();
  return (
    <GroupedSelect
      ref={ref}
      label={label}
      value={optionId(step)}
      unknown={isControl(step) ? words.step(step) : t("rules.absent", { name: words.actionHead(step) })}
      options={options}
      onChange={(id) => {
        const option = options.find((o) => o.id === id);
        const made = option?.make();
        if (!made) return;
        const next = keepTarget(made, step, words, option?.kinds);
        const keeps = hasBranches(next) && hasBranches(step);
        onChange(keeps ? { ...next, yes: step.yes ?? [], no: step.no ?? [] } : next, keeps);
      }}
    />
  );
}
