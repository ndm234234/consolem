import { useMemo, type Ref } from "react";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useWord } from "../../../core/i18n/useWord";
import { useSystem } from "../../../core/kinds/SystemProvider";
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
import type { RuleWords } from "../words";
import { scenarioOf, scenarioStep, taskOf, taskStep, useWork } from "../work/data";
import { useNouns } from "../work/names";
import { GroupedSelect } from "./GroupedSelect";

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
  | "output";
const FIND_WORDS: Readonly<Record<string, readonly FindWord[]>> = {
  email: ["mail", "eMail", "email"],
  push: ["notice", "phone", "axxonNet"],
  tg: ["telegram"],
  http: ["http", "webhook"],
  record: ["record"],
  replicate: ["copying", "copy"],
  output: ["output"],
};
/** Шаги, которые бывают только в сценарии: в правило их не поставить */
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
  const { triggers } = content;
  const { parts, scenarios } = useWork().ready;
  const { whole, part } = useNouns();
  return useMemo(() => {
    const alias = (action: string) => (FIND_WORDS[action] ?? []).map((w) => t(`rules.findAct.${w}`)).join("|");
    const event = firstEvent(eventOptions(kinds));
    const roleNamed = (name: string) => roles.find((r) => r.name === name)?.id;
    const ask = {
      text: t("rules.ask.start"),
      roles: [roleNamed(t("rules.ask.guard")), roleNamed(t("rules.ask.chief"))],
    };
    const declared = reference?.ruleActions ?? [];
    // Задания — рядом с действиями: правило и сценарий выбирают из одного списка
    const tasks = declared.some((a) => systemKey(a) === "rule.runtask")
      ? parts.map((p): StepOption => ({
          id: `w:${p.id}`,
          label: p.name,
          group: part.many,
          make: () => taskStep(p.id),
          alias: p.code ?? p.id,
        }))
      : [];
    const flows = declared.some((a) => systemKey(a) === "rule.runscenario")
      ? scenarios.map((s): StepOption => ({
          id: `f:${s.id}`,
          label: s.name,
          group: whole.many,
          make: () => scenarioStep(s.id),
          alias: s.code ?? s.id,
        }))
      : [];
    const system = declared
      .filter((a) => !["rule.runtask", "rule.runscenario"].includes(systemKey(a)))
      .map((a): StepOption => {
        const key = systemKey(a);
        const known = STEPS[key];
        return {
          id: `s:${key}`,
          label: word(`rules.step.${key}`, word(`rules.do.${key}`, key)),
          group: known ? t(`rules.stepg.${known.group}`) : word(`rules.source.${a.source}`, a.source),
          make: () => newSystemStep(a),
          alias: alias(a.action),
        };
      });
    const units = actionOptions(kinds).map((o): StepOption => ({
      id: `u:${o.id}`,
      // Как в старой консоли: подпись первого вида («Включить»), а не все через «/»
      label: text(o.labels[0]),
      group: text(o.group),
      make: () => newUnitStep(o, triggers, kinds),
      kinds: o.kinds,
      alias: alias(o.id),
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
          ),
      }));
    return [...[...units, ...system].sort((a, b) => place(a) - place(b)), ...tasks, ...flows, ...controls];
  }, [parts, part, scenarios, whole, kinds, reference, roles, triggers, depth, t, text, word]);
}

export const optionId = (s: RuleStep) =>
  taskOf(s) !== null
    ? `w:${taskOf(s)}`
    : scenarioOf(s) !== null
      ? `f:${scenarioOf(s)}`
      : isControl(s)
        ? `c:${s.control}`
        : isUnitStep(s)
          ? `u:${s.action}`
          : `s:${systemKey(s)}`;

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
        // Устройства прежнего пункта остаются, если подходят новому
        const same = isUnitStep(made) && isUnitStep(step) && words.suits(step.target, option?.kinds ?? []);
        const next = same ? { ...made, target: step.target } : made;
        const keeps = hasBranches(next) && hasBranches(step);
        onChange(keeps ? { ...next, yes: step.yes, no: step.no } : next, keeps);
      }}
    />
  );
}
