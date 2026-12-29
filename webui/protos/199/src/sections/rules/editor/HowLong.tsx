import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { FieldSchema } from "../../../form/schema";
import { limitError, limitValues } from "../limits";

const MINUTES = 10;
interface Props {
  /** Минуты шага; поля нет или 0 — без срока, пустая строка — число стёрли */
  value: unknown;
  /** Пределы числа, которые объявила система */
  schema: FieldSchema | undefined;
  onChange: (value: unknown) => void;
}
/** На сколько выключить: минуты или без срока (пункт D11). */
export function HowLong({ value, schema, onChange }: Props) {
  const t = useT();
  const id = useId();
  const forGood = value === undefined || value === null || value === 0;
  const shown = typeof value === "number" && value ? value : "";
  // Ноль система понимает как «без срока», а это говорит галочка: число — от минуты
  const limits = schema && { ...schema, minimum: Math.max(1, schema.minimum ?? 1) };
  const code = forGood ? null : limitError(limits, value);
  // Галочку сняли — вернуть прежнее число
  const [last, setLast] = useState(shown || MINUTES);
  return (
    <>
      <div className="st-long">
        <label htmlFor={id}>{t("rules.param.disable.minutes")}</label>
        <input
          id={id}
          type="number"
          min={1}
          step={1}
          disabled={forGood}
          aria-invalid={code ? true : undefined}
          aria-describedby={code ? `${id}err` : undefined}
          value={shown}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n > 0) setLast(n);
            // Ноль система поймёт как «без срока», а это говорит галочка
            onChange(n || "");
          }}
        />
        <span>{t("rules.min")}</span>
        <label className="rl-flag">
          <input
            type="checkbox"
            checked={forGood}
            aria-describedby={forGood ? `${id}hint` : undefined}
            onChange={() => onChange(forGood ? last : undefined)}
          />{" "}
          {t("rules.disable.forGood")}
        </label>
        {code && limits && (
          <div className="sub rl-err" role="alert" id={`${id}err`}>
            {t(`rules.mf.err.${code}`, limitValues(limits))}
          </div>
        )}
      </div>
      {forGood && (
        <div className="sub rl-cond-sub" id={`${id}hint`}>
          {t("rules.disable.forGoodHint")}
        </div>
      )}
    </>
  );
}
