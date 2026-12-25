import { useId, useState } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { GB, inUnit, sizeProblem, TB, useSizeText } from "./size";
import type { Disk } from "./volume";

interface Props {
  label: MessageKey;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string | undefined;
  hint?: MessageKey | undefined;
  bytes: unknown;
  disk?: Disk | undefined;
  disabled?: boolean;
  onChange: (bytes: number | undefined) => void;
}
/** Размер тома: число и единица, под ним — сколько на диске свободно. */
export function SizeField({ label, field, hint, bytes, disk, disabled = false, onChange }: Props) {
  const t = useT();
  const sizeText = useSizeText();
  const id = useId();
  const [unit, setUnit] = useState(typeof bytes === "number" && bytes < TB ? GB : TB);
  // Набранное, пока его набирают: «1,» ещё не число
  const [typed, setTyped] = useState<string | null>(null);
  const free = disk?.free ?? null;
  const problem = sizeProblem(bytes, free);
  return (
    <div data-field={field}>
      <label htmlFor={id}>{t(label)}</label>
      <div className="gb-in">
        <input
          id={id}
          type="number"
          min={unit === TB ? 0.1 : 1}
          step={unit === TB ? 0.1 : 1}
          disabled={disabled}
          value={typed ?? (typeof bytes === "number" ? inUnit(bytes, unit) : "")}
          onChange={(e) => {
            setTyped(e.target.value);
            onChange(e.target.value === "" ? undefined : Math.round(Number(e.target.value) * unit));
          }}
          onBlur={() => setTyped(null)}
        />
        <select
          className="vsz-unit"
          aria-label={t("stor.size.unit")}
          disabled={disabled}
          value={unit}
          onChange={(e) => {
            setTyped(null);
            setUnit(Number(e.target.value));
          }}
        >
          <option value={GB}>{t("stor.unit.gb")}</option>
          <option value={TB}>{t("stor.unit.tb")}</option>
        </select>
      </div>
      {disk && free !== null && (
        <div className="vsz-free">
          <span>
            <FormattedMessage
              id="stor.size.free"
              values={{ free: <b>{sizeText(free)}</b>, size: sizeText(disk.sizeBytes), disk: disk.disk }}
            />
          </span>
          {free >= GB && !disabled && (
            <Button
              small
              onClick={() => {
                // Вниз, как показывает поле: том не больше места на диске
                const step = unit === TB && free >= TB / 10 ? TB / 10 : GB;
                onChange(Math.round(Math.floor(free / step) * step));
              }}
            >
              {t("stor.size.all")}
            </Button>
          )}
        </div>
      )}
      {problem ? (
        <div className={problem === "big" ? "bk-hint vsz-msg vsz-warn" : "bk-hint vsz-msg vsz-err"}>
          {t(`stor.size.${problem}`, { disk: disk?.disk ?? "", free: sizeText(free) })}
        </div>
      ) : (
        hint && <div className="bk-hint vsz-msg">{t(hint)}</div>
      )}
    </div>
  );
}

/** Размер в плане. */
export function SizeValue({ value }: { value: unknown }) {
  return useSizeText()(value);
}
