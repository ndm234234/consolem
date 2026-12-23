import type { ReactNode } from "react";
import type { RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Icon } from "../../../ui/Icon";
import { useDropQuestion } from "../editor/useDropQuestion";
import { isJump, NOT_CHOSEN, OUTCOMES, withOutcome, worksIn, type Outcome } from "./flow";

const JUMPS = ["continue", "break"] as const;

interface Props {
  badge: ReactNode;
  label: string;
  /** Что будет без ветки: дальше, сбой; gone — исхода больше нет, ветку надо убрать */
  absent: "go" | "fail" | "gone";
  /** undefined — ветки нет */
  steps: RuleStep[] | undefined;
  /** Единственный переход показать пунктом своего списка, а не выбором в строке */
  own?: boolean;
  inLoop: boolean;
  /** Ниже предела веток вложенных пунктов не бывает */
  canNest: boolean;
  onChange: (steps: RuleStep[] | undefined, own: boolean) => void;
}
/** Что выбрано у исхода: «» — ветки нет, go — продолжить, steps — свои пункты, иначе переход */
export function outcomeValue(steps: readonly RuleStep[] | undefined, own = false) {
  if (!steps) return "";
  const only = steps.length === 1 ? steps[0] : undefined;
  return only && isJump(only) && !own ? only.control : steps.length ? "steps" : "go";
}
/** Что делать после исхода: одна строка. */
export function OutcomeSelect({ badge, label, absent, steps, own = false, inLoop, canNest, onChange }: Props) {
  const t = useT();
  const { control } = useSystem();
  const { question, ask } = useDropQuestion();
  const value = outcomeValue(steps, own);
  const choose = (v: string) =>
    onChange(
      v === "" ? undefined : v === "steps" ? [NOT_CHOSEN] : v === "continue" || v === "break" ? [{ control: v }] : [],
      v === "steps",
    );
  return (
    <div className="wk-out-line">
      {badge}
      <Icon name="chevron-right" />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          ask("work.drop", worksIn(steps ?? []), () => choose(v));
        }}
      >
        <option value="">{t(`rules.work.${absent}`)}</option>
        {(absent !== "go" || value === "go") && <option value="go">{t("rules.work.go")}</option>}
        {/* Переход — тоже вложенный пункт: глубже предела его не поставить */}
        {canNest && (
          <>
            {/* Уже выбранный переход виден, даже если система его больше не объявляет */}
            {inLoop &&
              JUMPS.filter((x) => control(x) || x === value).map((x) => (
                <option key={x} value={x}>
                  {t(`rules.ctl.${x}`)}
                </option>
              ))}
            <option value="steps">{t("rules.work.steps")}</option>
          </>
        )}
      </select>
      {question}
    </div>
  );
}

/** Исходы задания: объявленные и те, у которых осталась ветка. Исход, которого больше нет, виден, пока её не убрали. */
export const outcomesOf = (step: RuleRunWork, declared: readonly Outcome[] = OUTCOMES) =>
  OUTCOMES.filter((o) => declared.includes(o) || step.on?.[o]).map((outcome) => ({
    outcome,
    absent: !declared.includes(outcome) ? ("gone" as const) : outcome === "ok" ? ("go" as const) : ("fail" as const),
    steps: step.on?.[outcome],
    put: (list: RuleStep[] | undefined) => withOutcome(step, outcome, list),
  }));
