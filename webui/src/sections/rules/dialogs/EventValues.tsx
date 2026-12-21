import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { eventOf, isPlainEvent } from "../catalog";
import { CommitInput, numberOf } from "../editor/EventField";
import { eventFields, isNumber, putField, type EventField } from "../eventFields";
import { plain } from "../model";
import { useLists } from "../queries";
import { UnitValues } from "./UnitValues";
import type { RuleWords } from "../words";

interface Props {
  trigger: Pick<RuleTrigger, "event" | "match">;
  words: RuleWords;
  onChange: (match: RuleTrigger["match"]) => void;
}
/** Значения полей события пробного запуска: по одному, как их пришлёт устройство. */
export function EventValues({ trigger, words, onChange }: Props) {
  const t = useT();
  const { schedules } = useLists();
  const { match } = trigger;
  const option = eventOf(words.events, trigger);
  const fields = eventFields(option, match).filter((f) => f.type !== "other" && trigger.event !== "other");
  const isUnit = trigger.event === "unit";
  if (!fields.length && !isUnit) return null;
  // Значение пишут как есть: смысл границ правила здесь ни при чём
  const set = (f: EventField, value: unknown) =>
    onChange(f.load || f.name === "trend" ? direct(match, f.name, value) : putField(option, match, f.name, value));
  const choices = (f: EventField): { value: unknown; label: string }[] => {
    const named = (value: unknown) => {
      const text = words.fields.option(f, value);
      const bare = f.type === "bool" || isPlainEvent(trigger.event);
      return { value, label: bare ? text : t("rules.mf.option", { label: words.fields.label(f), value: text }) };
    };
    if (f.type === "bool") return [true, false].map(named);
    if (f.type === "sched")
      return schedules.map((s) => ({
        value: s.id,
        label: t("rules.mf.option", { label: words.fields.label(f), value: s.name }),
      }));
    return (f.schema.enum ?? []).map(named);
  };
  return (
    <div className="rl-ckev">
      <div className="sub">{t("rules.testValues")}</div>
      <div className="rl-ckf">
        {isUnit && <UnitValues match={match} onChange={onChange} />}
        {fields.map((f) => {
          const label = f.load ? t("rules.mf.valueName") : words.fields.label(f);
          const number = isNumber(f.type);
          if (number || f.type === "text")
            return (
              <div key={f.name} className="rl-f rl-ft">
                <span className="rl-lb">{f.load ? t("rules.mf.value") : words.fields.labelUnit(f)}</span>
                <CommitInput
                  type={number ? "number" : "text"}
                  aria-label={label}
                  value={plain(match[f.name])}
                  onCommit={(typed) => set(f, number ? numberOf(typed) : typed || undefined)}
                />
              </div>
            );
          const list = choices(f);
          return (
            <div key={f.name} className="rl-f">
              <select
                aria-label={label}
                value={plain(match[f.name])}
                onChange={(e) => set(f, list.find((x) => plain(x.value) === e.target.value)?.value)}
              >
                <option value="">{t("rules.mf.option", { label, value: "—" })}</option>
                {list.map((x) => (
                  <option key={plain(x.value)} value={plain(x.value)}>
                    {x.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
    </div>
  );
}
const direct = (match: RuleTrigger["match"], name: string, value: unknown) =>
  Object.fromEntries(Object.entries({ ...match, [name]: value }).filter(([, v]) => v !== undefined));
