import { useState } from "react";
import type { Rule, RuleContent, RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { newTrigger, type EventOption } from "../catalog";
import { markedKinds, ptzOnly } from "../kindMarks";
import { withTriggers, withWindow } from "../model";
import { Card, IconButton, LogicChips, NumberInput } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import type { RuleWords } from "../words";
import { Button } from "../../../ui/Button";
import { EventSelect } from "./EventSelect";
import { EventsDialog } from "./EventsDialog";
import { OrderList } from "./OrderList";
import { TriggerFields } from "./TriggerFields";

/**
 * Новое событие берёт «Весь домен», который уже выбран у событий правила, как «Где» окна «Несколько событий…» (1d11cd74).
 * Событию поворотной камеры домен не ставим: есть ли в нём поворотные камеры, знает только сервер.
 */
function sameDomain(c: RuleContent, o: EventOption): RuleTrigger {
  const made = newTrigger(o);
  const areas = new Set(
    c.triggers.map((x) => {
      const only = x.target?.include.length === 1 && !x.target.exclude.length ? x.target.include[0] : undefined;
      return only?.area === "domain" ? only.uid : "";
    }),
  );
  const [uid] = [...areas];
  if (areas.size !== 1 || !uid || ptzOnly(markedKinds(o.event.id, o.kinds))) return made;
  return { ...made, target: { include: [{ area: "domain", uid }], exclude: [], gone: [], fromEvent: false } };
}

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
  const features = useReference()?.ruleFeatures ?? [];
  const any = c.whenLogic === "any";
  const many = c.triggers.length > 1;
  const [several, setSeveral] = useState(false);
  const noAny = !features.includes("whenAny");
  const add = (o: EventOption) => {
    // Второе событие обычно значит «или»
    const both = c.triggers.length === 1 && !c.windowSec && features.includes("whenAny");
    onChange(withTriggers({ ...c, ...(both && { whenLogic: "any" }) }, [...c.triggers, sameDomain(c, o)]));
  };
  const remove = (i: number) => {
    const left = c.triggers.toSpliced(i, 1);
    // У одного события связки нет: поле уходит из правила, как в старой консоли (по умолчанию — all)
    const alone = { ...c };
    if (left.length < 2) Reflect.deleteProperty(alone, "whenLogic");
    onChange(withTriggers(alone, left));
  };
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
          <IconButton icon="x" label={t("rules.remove")} onClick={() => remove(i)} />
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
            onPick={add}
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
        {many && features.includes("whenAny") && (
          <LogicChips
            label={t("rules.f.whenLogic")}
            value={any ? "any" : "all"}
            names={{ any: t("rules.when.any"), all: t("rules.when.all") }}
            onChange={(whenLogic) => onChange(withWindow({ ...c, whenLogic }))}
          />
        )}
        {many && !any && (
          <span className="rl-win">
            {t("rules.within")}{" "}
            <NumberInput
              label={t("rules.f.window")}
              min={1}
              max={3600}
              free
              value={c.windowSec}
              onChange={(windowSec) => onChange({ ...c, windowSec })}
            />{" "}
            {t("rules.sec")}
          </span>
        )}
      </div>
      <p className="sub">
        {t("rules.matchHint")} {many && t(any ? "rules.matchHint.any" : "rules.matchHint.all")}
      </p>
      <label className="rl-flag">
        <input
          type="checkbox"
          checked={c.runMode === "manual"}
          onChange={() => onChange({ ...c, runMode: c.runMode === "manual" ? "always" : "manual" })}
        />{" "}
        {t("rules.f.manualOnly")}
      </label>
      <OrderList rule={rule} content={c} />
    </Card>
  );
}
