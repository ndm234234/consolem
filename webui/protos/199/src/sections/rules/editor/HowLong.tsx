import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";

const MINUTES = 10;
interface Props {
  /** Минуты шага; поля нет или 0 — без срока, пустая строка — число стёрли */
  value: unknown;
  onChange: (value: unknown) => void;
}
/** На сколько выключить: минуты или без срока (пункт D11). */
export function HowLong({ value, onChange }: Props) {
  const t = useT();
  const id = useId();
  const forGood = value === undefined || value === null || value === 0;
  const shown = typeof value === "number" && value > 0 ? value : "";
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
          value={shown}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n) setLast(n);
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
      </div>
      {forGood && (
        <div className="sub rl-cond-sub" id={`${id}hint`}>
          {t("rules.disable.forGoodHint")}
        </div>
      )}
    </>
  );
}
