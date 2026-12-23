import { useState } from "react";
import type { Rule, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { withTriggers } from "../model";
import { Card, IconButton } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import type { RuleWords } from "../words";
import { Button } from "../../../ui/Button";
import { EventSelect } from "./EventSelect";
import { EventsDialog } from "./EventsDialog";
import { OrderList } from "./OrderList";
import { TriggerFields } from "./TriggerFields";
import { addTrigger, dropTrigger, sameDomain } from "./triggers";
import { ManualOnly, WhenLogic } from "./WhenFields";

interface Props {
  content: RuleContent;
  rule: Rule | null;
  words: RuleWords;
  error: string | undefined;
  onChange: (content: RuleContent) => void;
}
/** «Если»: события, которые запускают правило. */
export function TriggersCard({ content: c, rule, words, error, onChange }: Props) {
  const t = useT();
  const any = c.whenLogic === "any";
  const many = c.triggers.length > 1;
  const [several, setSeveral] = useState(false);
  const noAny = !useReference()?.ruleFeatures?.includes("whenAny");
  return (
    <Card title={t("rules.when")} error={error}>
      {c.triggers.map((x, i) => (
        <Row at={`when:${i}`} className="rl-row" key={i}>
          <div className="rl-n">{t(i === 0 ? "rules.if" : any ? "rules.sum.or" : "rules.sum.and")}</div>
          <TriggerFields
            label={t("rules.aria.triggerKind", { n: i + 1 })}
            trigger={x}
            words={words}
            onChange={(next) => onChange(withTriggers(c, c.triggers.with(i, next)))}
          />
          <IconButton icon="x" label={t("rules.remove")} onClick={() => onChange(dropTrigger(c, i))} />
        </Row>
      ))}
      <div className="rl-foot">
        <div className="rl-f rl-addev">
          <EventSelect
            label={t("rules.addEvent")}
            value=""
            first={t("rules.addEventPick")}
            unknown=""
            words={words}
            onPick={(o) => onChange(addTrigger(c, sameDomain(c, o), !noAny))}
          />
          <Button
            small
            disabled={noAny}
            title={t(noAny ? "rules.evp.noAny" : "rules.evp.btnTip")}
            onClick={() => setSeveral(true)}
          >
            {t("rules.evp.btn")}
          </Button>
        </div>
        {several && <EventsDialog content={c} words={words} onChange={onChange} onClose={() => setSeveral(false)} />}
        <WhenLogic content={c} onChange={onChange} />
      </div>
      <p className="sub">
        {t("rules.matchHint")} {many && t(any ? "rules.matchHint.any" : "rules.matchHint.all")}
      </p>
      <ManualOnly content={c} onChange={onChange} />
      <OrderList rule={rule} content={c} />
    </Card>
  );
}
