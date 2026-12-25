import type { RuleTrigger, RuleWaitEvent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { newTrigger } from "../catalog";
import { NO_EVENT, stepEvents, WAIT_EVENTS_MAX, withEvents } from "../model";
import { IconButton } from "../parts";
import { useReference } from "../queries";
import type { RuleWords } from "../words";
import { EventSelect } from "./EventSelect";
import { TriggerFields } from "./TriggerFields";
import "./waits.css";

interface Props {
  step: RuleWaitEvent;
  words: RuleWords;
  onChange: (step: RuleWaitEvent) => void;
}
/** События, которых ждёт шаг: любое из них кончает ожидание. */
export function WaitEvents({ step, words, onChange }: Props) {
  const t = useT();
  const many = useReference()?.ruleFeatures?.includes("waitAny") ?? false;
  const events = stepEvents(step).filter((x) => x.event !== "");
  const set = (next: readonly RuleTrigger[]) => onChange(withEvents(step, next.length ? next : [NO_EVENT]));
  const canAdd = !events.length || (many && events.length < WAIT_EVENTS_MAX);
  return (
    <div className="wt-events" role="group" aria-label={t("rules.wait.events")}>
      {events.map((x, i) => (
        <div className="wt-event" key={i}>
          <span className="wt-or">{i > 0 && t("rules.sum.or")}</span>
          <div className="wt-fields">
            <TriggerFields
              label={events.length > 1 ? t("rules.wait.eventN", { n: i + 1 }) : t("rules.waitedEvent")}
              trigger={x}
              words={words}
              onChange={(next) => set(events.with(i, next))}
            />
          </div>
          <IconButton
            icon="x"
            label={t("rules.wait.removeN", { n: i + 1 })}
            tip={t("rules.wait.remove")}
            onClick={() => set(events.toSpliced(i, 1))}
          />
        </div>
      ))}
      {canAdd && (
        <div className="wt-add">
          <div className="rl-f rl-addev">
            <EventSelect
              label={t("rules.addEvent")}
              value=""
              first={t("rules.addEventPick")}
              unknown=""
              words={words}
              onPick={(o) => set([...events, newTrigger(o)])}
            />
          </div>
          {events.length > 1 && <span className="sub">{t("rules.wait.anyHint")}</span>}
        </div>
      )}
      {!canAdd && many && <p className="sub wt-add">{t("rules.wait.max", { n: WAIT_EVENTS_MAX })}</p>}
    </div>
  );
}
