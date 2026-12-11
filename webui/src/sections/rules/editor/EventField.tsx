import { useId, useState, type InputHTMLAttributes } from "react";
import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { boundsOf, isLeave, rangeOf, withBound, type Bound, type EventField as Field } from "../eventFields";
import { plain } from "../model";
import type { RuleWords } from "../words";

export interface FieldProps {
  field: Field;
  match: RuleTrigger["match"];
  words: RuleWords;
  onChange: (value: unknown) => void;
}
interface CommitProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string | number;
  onCommit: (value: string) => void;
}
/** Поле пишет значение, когда из него ушли, и по Enter. */
export function CommitInput({ value, onCommit, ...rest }: CommitProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const commit = () => {
    if (typed !== null && typed !== String(value)) onCommit(typed);
    setTyped(null);
  };
  return (
    <input
      {...rest}
      value={typed ?? value}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
}
export const numberOf = (typed: string) =>
  typed === "" || !Number.isFinite(Number(typed)) ? undefined : Number(typed);

/** Число или «от — до». */
export function NumberField({ field, match, words, onChange }: FieldProps) {
  const t = useT();
  const { schema, load } = field;
  if (words.fields.noLeave(field, match)) return <div className="sub rl-cond-sub">{t("rules.mf.noLeave")}</div>;
  const leave = isLeave(field, match);
  const bounds = boundsOf(field, match);
  const head = load ? "" : words.fields.labelUnit(field);
  const error = words.fields.error(field, match);
  const now = match[field.name];
  const nameOf = (b: Bound) => {
    if (b === "=") return "";
    if (load) return t(leave ? `rules.mf.${b}` : "rules.mf.value");
    return t(b === "min" ? "rules.mf.from" : "rules.mf.to");
  };
  const tip = leave ? "rules.mf.tipOut" : "rules.mf.tip";
  return (
    <div className="rl-fn" title={bounds.length > 1 ? t(tip) : undefined}>
      {head && <span className="rl-lb">{head}</span>}
      {bounds.map((b) => (
        <BoundInput
          key={b}
          name={nameOf(b)}
          head={head}
          schema={schema}
          value={b === "=" ? (typeof now === "number" ? now : "") : (rangeOf(now)[b] ?? "")}
          hint={b === "=" ? t("rules.mf.any") : undefined}
          onCommit={(n) => onChange(withBound(field, match, b, n))}
        />
      ))}
      {load && bounds.length === 1 && (
        <span className="rl-lb">{t(match["trend"] === "down" ? "rules.mf.orLower" : "rules.mf.orHigher")}</span>
      )}
      {error && (
        <div className="sub rl-err" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
interface BoundProps {
  name: string;
  head: string;
  schema: Field["schema"];
  value: number | "";
  /** Пустое одно значение — «любое значение» (1d11cd74) */
  hint?: string | undefined;
  onCommit: (n: number | undefined) => void;
}
function BoundInput({ name, head, schema, value, hint, onCommit }: BoundProps) {
  return (
    <>
      {name && <span className="rl-lb">{name}</span>}
      <CommitInput
        type="number"
        step={schema.type === "integer" ? 1 : "any"}
        min={schema.minimum}
        max={schema.maximum}
        placeholder={hint}
        aria-label={[head, name].filter(Boolean).join(": ")}
        value={value}
        onCommit={(typed) => onCommit(numberOf(typed))}
      />
    </>
  );
}

/** Текст с подсказками из схемы. */
export function TextField({ field, match, words, onChange }: FieldProps) {
  const id = useId();
  const { examples = [], maxLength } = field.schema;
  const label = words.fields.label(field);
  return (
    <div className="rl-f rl-ft">
      <span className="rl-lb">{label}</span>
      <CommitInput
        type="text"
        list={examples.length ? id : undefined}
        maxLength={maxLength}
        placeholder={String(examples[0] ?? "")}
        aria-label={label}
        value={plain(match[field.name])}
        onCommit={(typed) => onChange(typed || undefined)}
      />
      {examples.length > 0 && (
        <datalist id={id}>
          {examples.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      )}
    </div>
  );
}
