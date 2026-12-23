import type { Rule, RuleCondition, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Card, IconButton, LogicChips } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import type { RuleWords } from "../words";
import { ConditionFields, useConditionKinds } from "./ConditionFields";
import { GroupedSelect } from "./GroupedSelect";
import { ModeFlags } from "./ModeFlags";

interface Props {
  content: RuleContent;
  rule: Rule | null;
  words: RuleWords;
  error: string | undefined;
  onChange: (content: RuleContent) => void;
}
/** «При условии» и режимы, которые выключают правило. */
export function ConditionsCard({ error, ...props }: Props) {
  const t = useT();
  const { conditions, condLogic } = props.content;
  const any = conditions.length > 1 && condLogic === "any";
  return (
    <Card title={t("rules.cond")} error={error}>
      <ConditionRows {...props} />
      <ModeFlags rule={props.rule} />
      <p className="sub">
        {t(any ? "rules.cond.anyHint" : "rules.cond.allHint")} {t("rules.cond.more")}
      </p>
    </Card>
  );
}

/** Условия строками и «Добавить условие». */
export function ConditionRows({ content: c, rule, words, onChange }: Omit<Props, "error">) {
  const t = useT();
  const reference = useReference();
  const { options, make } = useConditionKinds();
  const many = c.conditions.length > 1;
  const any = many && c.condLogic === "any";
  const set = (conditions: RuleCondition[]) => onChange({ ...c, conditions });
  return (
    <>
      {c.conditions.map((x, i) => (
        <Row at={`cond:${i}`} className="rl-row" key={i} {...(x.kind === "mode" && { style: { display: "none" } })}>
          <div className="rl-n">{t(i === 0 ? "rules.if" : any ? "rules.sum.or" : "rules.sum.and")}</div>
          <ConditionFields
            n={i + 1}
            condition={x}
            rule={rule}
            name={c.name}
            words={words}
            onChange={(next) => set(c.conditions.with(i, next))}
          />
          <IconButton icon="x" label={t("rules.remove")} onClick={() => set(c.conditions.toSpliced(i, 1))} />
        </Row>
      ))}
      {!c.conditions.length && <p className="sub">{t("rules.cond.none")}</p>}
      <div className="rl-foot">
        {options[0] && (
          <div className="rl-addev">
            <GroupedSelect
              label={t("rules.addCond")}
              value=""
              first={`${t("rules.addCond")}…`}
              unknown=""
              options={options}
              onChange={(kind) => set([...c.conditions, make(kind)])}
            />
          </div>
        )}
        {many && reference?.ruleFeatures?.includes("condAny") && (
          <LogicChips
            label={t("rules.f.condLogic")}
            value={any ? "any" : "all"}
            names={{ any: t("rules.cond.logic.any"), all: t("rules.cond.logic.all") }}
            onChange={(condLogic) => onChange({ ...c, condLogic })}
          />
        )}
      </div>
    </>
  );
}
