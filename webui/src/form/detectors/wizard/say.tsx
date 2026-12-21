import { FormattedMessage } from "react-intl";
import type { RuleCreate } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { WizardDraft } from "./draft";
import { useRuleParts } from "./ruleParts";
import { useOtherEvent } from "../useOtherEvent";
import type { WizardPlan } from "./usePlan";

/** Событие other словами (прототип 152): вид нового детектора, камеры и «новый детектор», а не «Детектор: другой вид». */
export function useOtherWhen({ choice, fit, perDetector }: WizardPlan): string {
  const t = useT();
  const { named } = useOtherEvent();
  if (!choice) return "";
  const names = fit.map((c) => c.name);
  const where =
    names.length === 1
      ? (names[0] ?? "")
      : t(perDetector ? "det.wz.otherEach" : "det.wz.otherWhere", {
          n: names.length,
          names:
            names.length > 2
              ? t("det.wz.otherMore", { names: names.slice(0, 2).join(", "), n: names.length - 2 })
              : names.join(", "),
        });
  return t("det.wz.otherWhen", { event: named(choice.name), where, n: fit.length });
}

/** Правила мастера: события и действия; у события other — своя подпись. */
export function PlanRows({ rules, other }: { rules: readonly RuleCreate[]; other: string }) {
  const { Plan, Actions } = useRuleParts();
  if (!other) return <Plan rules={rules} />;
  return rules.map((r, i) => (
    <div className="dc-plan" key={i}>
      <div>{other}</div>
      <div className="dc-plan-s">
        <Actions rules={[r]} />
      </div>
    </div>
  ));
}

/** Правило словами на «Проверке»: что сделает сервер, когда детектор сработает. */
export function RuleSay({ draft: { rule }, first }: { draft: WizardDraft; first: RuleCreate | undefined }) {
  const t = useT();
  const { Actions } = useRuleParts();
  const say = (text: string) => <p className="dc-rule-say">{text}</p>;
  if (rule.mode === "none") return say(t("det.wz.withoutRule"));
  if (rule.mode === "record" || rule.mode === "alarm") {
    const n = rule.minutes;
    if (n === null) return say(t(rule.mode === "alarm" ? "det.wz.say.alarmEvent" : "det.wz.say.recordEvent"));
    return say(t(rule.mode === "alarm" ? "det.wz.say.alarm" : "det.wz.say.record", { n }));
  }
  if (rule.mode !== "custom" || !first) return null;
  return (
    <p className="dc-rule-say">
      <FormattedMessage
        id="det.wz.say.custom"
        values={{ list: <Actions rules={[{ ...first, conditions: [], logOnly: false }]} /> }}
      />
    </p>
  );
}
