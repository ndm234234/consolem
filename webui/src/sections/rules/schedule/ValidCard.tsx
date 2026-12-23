import { useId } from "react";
import type { ScheduleWrite } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { DateInput } from "../../../ui/DateInput";
import { Card } from "../parts";

type Valid = ScheduleWrite["valid"];
/** Срок действия расписания. */
export function ValidCard({ valid, onChange }: { valid: Valid; onChange: ((valid: Valid) => void) | null }) {
  const t = useT();
  const id = useId();
  const input = (name: "from" | "to") => (
    <div>
      <label htmlFor={id + name}>{t(`rules.valid.${name}`)}</label>
      <DateInput
        id={id + name}
        aria-label={t(`rules.valid.${name}Long`)}
        value={valid[name]}
        disabled={!onChange}
        onChange={(date) => onChange?.({ ...valid, [name]: date })}
      />
    </div>
  );
  return (
    <Card title={t("rules.valid")}>
      <div className="g">
        {input("from")}
        {input("to")}
      </div>
      <p className="sub">{t("rules.valid.hint")}</p>
    </Card>
  );
}
