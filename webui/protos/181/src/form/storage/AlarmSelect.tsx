import { useT } from "../../core/i18n/I18n";
import { alarmChoices } from "./alarmArchive";
import type { Row } from "./recording";

interface Props {
  rows: readonly Row[];
  /** Выбранный архив; пусто — «Как основной архив» */
  value: unknown;
  /** Название архива в списке */
  label: (archiveId: string) => string;
  disabled?: boolean;
  id?: string;
  className?: string;
  ariaLabel?: string;
  onChange: (archiveId: string | undefined) => void;
}
/** Выбор архива тревог: первое — «Как основной архив» (в черновик идёт «нет значения»), дальше архивы этой камеры. */
export function AlarmSelect({ rows, value, label, disabled = false, id, className, ariaLabel, onChange }: Props) {
  const t = useT();
  const choices = alarmChoices(rows);
  const current = typeof value === "string" ? value : "";
  // Сервер назвал архив, которого нет среди строк камеры: показываем его, а не молча подменяем выбор
  const extra = current !== "" && !choices.includes(current);
  return (
    <select
      {...(id !== undefined && { id })}
      {...(className !== undefined && { className })}
      {...(ariaLabel !== undefined && { "aria-label": ariaLabel })}
      value={current}
      disabled={disabled}
      title={current === "" ? t("rec.alarm.main") : label(current)}
      onChange={(e) => onChange(e.target.value || undefined)}
    >
      <option value="">{t("rec.alarm.main")}</option>
      {[...(extra ? [current] : []), ...choices].map((archiveId) => (
        <option key={archiveId} value={archiveId}>
          {label(archiveId)}
        </option>
      ))}
    </select>
  );
}
