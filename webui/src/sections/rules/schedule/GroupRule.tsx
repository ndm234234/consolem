import type { DayGroupWrite } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { wholeYear } from "../../../core/zone";
import { IconButton } from "../parts";
import { DAYS, MONTHS } from "./days";
import { useScheduleText } from "./useScheduleText";

type Rule = DayGroupWrite["rules"][number];
const NTH = ["1", "2", "3", "4", "last"] as const;

interface Props {
  rule: Rule;
  /** Номер строки */
  n: number;
  onChange: ((next: Rule | null) => void) | null;
}
/** Строка группы особых дней: период или «второе воскресенье мая». */
export function GroupRule({ rule: r, n, onChange }: Props) {
  const t = useT();
  const text = useScheduleText();
  const disabled = !onChange;
  const set = (next: Partial<Rule>) => onChange?.({ ...r, ...next });
  const drop = onChange && (
    <IconButton
      icon="x"
      label={t("rules.days.dropN", { n })}
      tip={t("rules.days.drop")}
      onClick={() => onChange(null)}
    />
  );
  if (r.type === "ord")
    return (
      <div className="rl-row">
        <div className="rl-f">
          <select
            aria-label={t("rules.days.nth")}
            value={String(r.nth ?? 1)}
            disabled={disabled}
            onChange={(e) => set({ nth: e.target.value === "last" ? "last" : Number(e.target.value) })}
          >
            {NTH.map((n) => (
              <option key={n} value={n}>
                {t(`rules.days.nth.${n}`, { dow: String(r.dow ?? 1) })}
              </option>
            ))}
          </select>
        </div>
        <div className="rl-f">
          <select
            aria-label={t("rules.days.dow")}
            value={r.dow ?? 1}
            disabled={disabled}
            onChange={(e) => set({ dow: Number(e.target.value) })}
          >
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {text.dayName(d)}
              </option>
            ))}
          </select>
        </div>
        <div className="rl-f">
          <select
            aria-label={t("rules.days.month")}
            value={r.month ?? 0}
            disabled={disabled}
            onChange={(e) => set({ month: Number(e.target.value) })}
          >
            <option value={0}>{t("rules.days.everyMonth")}</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {text.monthOf(m)}
              </option>
            ))}
          </select>
        </div>
        {drop}
      </div>
    );
  const from = r.from ?? "";
  return (
    <div className="rl-row">
      <div className="rl-f sch-f-d">
        <input
          type="date"
          aria-label={t("rules.valid.from")}
          defaultValue={from}
          disabled={disabled}
          onBlur={(e) => {
            const next = e.target.value;
            // Год не дописали — в поле снова прежняя дата
            if (next && !wholeYear(next)) e.target.value = from;
            else if (next && next !== from) set({ from: next, ...(r.to && r.to < next && { to: "" }) });
          }}
        />
      </div>
      <span>–</span>
      <div className="rl-f sch-f-d">
        <input
          type="date"
          aria-label={t("rules.valid.to")}
          min={from}
          defaultValue={r.to ?? ""}
          disabled={disabled}
          onBlur={(e) => {
            const next = e.target.value;
            if (next && !wholeYear(next)) e.target.value = r.to ?? "";
            else if (next !== (r.to ?? "")) set({ to: next });
          }}
        />
      </div>
      <label className="rl-flag" style={{ margin: 0 }}>
        <input
          type="checkbox"
          checked={r.yearly ?? false}
          disabled={disabled}
          onChange={(e) => set({ yearly: e.target.checked })}
        />{" "}
        {t("rules.days.yearly")}
      </label>
      <span className="sub sch-rt">{text.dayRule(r)}</span>
      {drop}
    </div>
  );
}
