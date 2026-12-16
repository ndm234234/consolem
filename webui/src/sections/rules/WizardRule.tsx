import { useSystem } from "../../core/kinds/SystemProvider";
import { useEffect } from "react";
import type { RuleCreate } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { OwnRule } from "../../form/detectors/wizard/draft";
import { ConditionRows } from "./editor/ConditionsCard";
import { StepList } from "./editor/StepList";
import { useExample } from "./editor/useExample";
import { useProblems } from "./ruleIssue";
import { useRuleWords } from "./words";

interface RulesProps {
  rules: readonly RuleCreate[];
}
/** События правил, которые создаст мастер детекторов. */
export function WizardEvents({ rules }: RulesProps) {
  const words = useRuleWords(rules);
  return rules.map((r, i) => (
    <div className="dc-plan" key={i}>
      {r.triggers.map(words.trigger).join("; ")}
    </div>
  ));
}
/** Правила, которые создаст мастер: событие и действия. */
export function WizardPlan({ rules }: RulesProps) {
  const words = useRuleWords(rules);
  return rules.map((r, i) => (
    <div className="dc-plan" key={i}>
      <div>{r.triggers.map(words.trigger).join("; ")}</div>
      <div className="dc-plan-s">
        <WizardActions rules={[r]} />
      </div>
    </div>
  ));
}
export function WizardActions({ rules }: RulesProps) {
  const t = useT();
  const words = useRuleWords(rules);
  return rules
    .map((r) =>
      [
        r.steps.map((s) => words.step(s, { content: r })).join("; ") || t("det.wz.noActions"),
        r.conditions.length > 0 && t("det.wz.conditions", { n: r.conditions.length }),
        r.logOnly && t("det.wz.logOnly"),
      ]
        .filter(Boolean)
        .join(" · "),
    )
    .join("; ");
}

/** Что не так с правилом мастера; мастер ждёт, пока это исправят. */
export function WizardIssues({ rule, onBroken }: { rule: RuleCreate; onBroken: (broken: boolean) => void }) {
  const words = useRuleWords([rule]);
  const issues = useProblems(words, [rule]).of(rule, null);
  const broken = issues.length > 0;
  useEffect(() => {
    onBroken(broken);
    return () => onBroken(false);
  }, [broken, onBroken]);
  return issues.map((x) => (
    <div className="nt" key={x}>
      {x}
    </div>
  ));
}
interface EditorProps {
  rule: RuleCreate;
  onChange: (own: OwnRule) => void;
  onBroken: (broken: boolean) => void;
}
/** Правило мастера подробно: условия, действия, «Только журнал». */
export function WizardEditor({ rule, onChange, onBroken }: EditorProps) {
  const t = useT();
  const words = useRuleWords([rule]);
  const example = useExample(null, rule, words);
  const { ruleField } = useSystem();
  const put = (change: Partial<RuleCreate>) => {
    const { conditions, condLogic, steps, logOnly } = { ...rule, ...change };
    onChange({ conditions, steps, logOnly, ...(condLogic && { condLogic }) });
  };
  return (
    <>
      <div className="dc-sec">{t("rules.cond")}</div>
      <ConditionRows content={rule} rule={null} words={words} onChange={put} />
      <div className="dc-sec">{t("rules.then")}</div>
      <StepList
        steps={rule.steps}
        content={rule}
        words={words}
        selfId={null}
        example={example}
        checks={[]}
        onChange={(steps) => put({ steps })}
      />
      <WizardIssues rule={rule} onBroken={onBroken} />
      {(ruleField("logOnly") || rule.logOnly) && (
        <label className="dc-on">
          <input type="checkbox" checked={rule.logOnly} onChange={(e) => put({ logOnly: e.target.checked })} />
          <span>
            {t("det.wz.watch")}
            <small>{t("det.wz.watchAbout")}</small>
          </span>
        </label>
      )}
    </>
  );
}
