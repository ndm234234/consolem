import type { Rule, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { systemKey } from "../catalog";
import { allSteps, contentOf, isScenario, isSystemStep } from "../model";
import { useLists } from "../queries";
import { useProblems } from "../ruleIssue";
import { useTimeCondition } from "../useTimeCondition";
import type { RuleWords } from "../words";
import { ruleScheme } from "./fromRule";
import { Scheme } from "./Scheme";

interface Props {
  content: RuleContent;
  /** null — правила на сервере ещё нет */
  rule: Rule | null;
  words: RuleWords;
  /** Отказы сервера о событиях, условиях и действиях: их карточек на экране нет */
  errors: readonly string[];
}
/** Схема вместо карточек «Если», «При условии» и «То». Только показывает: правят список. */
export function SchemeCard(props: Props) {
  const t = useT();
  return (
    <section className="card" aria-label={t("rules.flow")}>
      <div className="cb">
        <SchemeBody {...props} />
      </div>
    </section>
  );
}
export function SchemeBody({ content, rule, words, errors }: Props) {
  const t = useT();
  const { rules, modes } = useLists();
  const check = useProblems(words, [content]);
  const time = useTimeCondition(words);
  const id = rule?.id;
  const runs = (r: Rule) =>
    allSteps(r.steps).some((s) => isSystemStep(s) && systemKey(s) === "rule.runrule" && s.ruleId === id);
  const items = ruleScheme(content, {
    t,
    words,
    time,
    was: rule && contentOf(rule),
    problems: check.items(content, id ?? null),
    callers: id === undefined ? [] : rules.filter((r) => r.id !== id && runs(r)),
    modes: id === undefined ? [] : modes.filter((m) => !m.off?.all && m.off?.ruleIds.includes(id)),
  });
  return (
    <>
      {errors.map((text) => (
        <div className="nt err" role="alert" key={text}>
          {text}
        </div>
      ))}
      <div className="rch">
        <Scheme items={items} />
      </div>
      {isScenario(content) && <p className="sub rch-note">{t("rules.work.hint")}</p>}
      <p className="sub rch-note">{t(isScenario(content) ? "rules.work.note" : "rules.flow.note")}</p>
    </>
  );
}
