import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { containsOf } from "../../../form/rules/contains";
import { eventName, eventOf, isPlainEvent, newTrigger, strayKind } from "../catalog";
import { eventFields, isNumber, isSet, putField, type EventField } from "../eventFields";
import { markedKinds } from "../kindMarks";
import { useReference } from "../queries";
import { ContainsField } from "./ContainsField";
import type { RuleWords } from "../words";
import { EntryField } from "./EntryField";
import { NumberField, TextField } from "./EventField";
import { EventSelect } from "./EventSelect";
import { MatchJson } from "./MatchJson";
import { hasOptions, MatchSelect } from "./MatchSelect";
import { ScheduleField } from "./ScheduleField";
import { TargetButton } from "./TargetButton";
import { UnitEventFields } from "./UnitEvent";
import { matchForTarget } from "./unitMatch";
import { useAcsSystems } from "./useTemplates";

interface Props {
  label: string;
  trigger: RuleTrigger;
  words: RuleWords;
  /** Событие, которого ждёт шаг: у него бывает устройство события правила */
  fromEvent?: boolean;
  onChange: (trigger: RuleTrigger) => void;
}
/** Событие: вид, объект, уточнения. */
export function TriggerFields({ label, trigger, words, fromEvent = false, onChange }: Props) {
  const t = useT();
  const text = useText();
  const { can } = useSystem();
  const systems = useAcsSystems();
  const { match } = trigger;
  const option = eventOf(words.events, trigger);
  const isEntry = (name: string) => name === "entryId" && can("listUnitEntries");
  // «Текст содержит» — после выбора слова, как в старой
  const all = eventFields(option, match).toSorted(
    (a, b) => Number(a.type === "contains") - Number(b.type === "contains"),
  );
  // «Текст содержит» — если система его понимает; тогда выбор слова — только у правила, где слово уже есть
  const features = useReference()?.ruleFeatures ?? [];
  const lineOn = features.includes("matchText") && all.some((f) => f.type === "contains");
  const fields = all.filter(({ name, schema, type }) => {
    if (type === "contains") return lineOn;
    if (lineOn && trigger.event === "text" && name === "word" && !isSet(match[name])) return false;
    // У другой фразы «содержит» своего поля нет: её показывает JSON
    return (
      containsOf(match[name]) === null && (!isPlainEvent(trigger.event) || hasOptions(trigger.event, name, schema))
    );
  });
  const list = match["listId"];
  const set = (name: string, value: unknown) => onChange({ ...trigger, match: putField(option, match, name, value) });
  const fieldView = (field: EventField) => {
    const { name, type } = field;
    const props = { field, match, words, onChange: (v: unknown) => set(name, v) };
    if (isEntry(name))
      return (
        typeof list === "string" && (
          <EntryField key={list} list={list} value={match[name]} onChange={(v) => set(name, v)} />
        )
      );
    if (name === "listId" && match["presence"] === "none") return null;
    if (isNumber(type)) return <NumberField key={name} {...props} />;
    if (type === "text") return <TextField key={name} {...props} />;
    if (type === "contains") return <ContainsField key={name} {...props} target={trigger.target} />;
    if (type === "sched") return <ScheduleField key={name} {...props} />;
    return <MatchSelect key={name} field={field} trigger={trigger} words={words} onChange={props.onChange} />;
  };
  return (
    <>
      <div className="rl-f">
        <EventSelect
          label={label}
          value={option?.key ?? ""}
          unknown={
            !option
              ? trigger.event
              : strayKind(words.events, trigger) === undefined
                ? eventName(option, text)
                : t("rules.absent", { name: eventName(option, text) })
          }
          words={words}
          onPick={(o) =>
            onChange({ ...newTrigger(o), target: words.suits(trigger.target, o.kinds) ? trigger.target : null })
          }
        />
      </div>
      <TargetButton
        target={trigger.target}
        kinds={trigger.kinds ? markedKinds(trigger.event, trigger.kinds) : words.eventKinds(trigger)}
        words={words}
        use="when"
        fromEvent={fromEvent}
        event={trigger.event}
        onChange={(target) =>
          onChange({
            ...trigger,
            target,
            // Шаблона прежней системы у новой нет: он уходит вместе с деталями (прототип 177, F265)
            ...(trigger.event === "unit" && { match: matchForTarget(match, target, systems) }),
          })
        }
      />
      {trigger.event === "unit" ? (
        // Единица СКУД: шаблон, фаза, состояние и детали шаблона (прототип 177, F265)
        <UnitEventFields trigger={trigger} words={words} onChange={onChange} />
      ) : (
        <>
          {fields.map(fieldView)}
          <MatchJson
            key={trigger.event}
            label={t("rules.matchJson")}
            match={match}
            hidden={fields.map((f) => f.name)}
            onChange={(next) => onChange({ ...trigger, match: next })}
          />
        </>
      )}
    </>
  );
}
