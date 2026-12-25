import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import { str, volumeFile } from "./volume";

interface Props {
  value: unknown;
  /** Набранное, пока оно не стало именем файла; null — в поле имя тома */
  typed: string | null;
  onTyped: (typed: string | null) => void;
  /** Что не так с именем, словами */
  error: string | null;
  /** Созданный том: в черновик идёт только законченное имя без ошибки, иначе в плане окажется обрывок набранного */
  whole: boolean;
  disabled?: boolean;
  onChange: (file: string) => void;
}
/** Имя файла тома. */
export function FileField({ value, typed, onTyped, error, whole, disabled = false, onChange }: Props) {
  const t = useT();
  const id = useId();
  // Имя с ошибкой остаётся в поле, пока его не исправят
  const done = () => {
    if (typed === null || error) return;
    onTyped(null);
    if (whole && volumeFile(typed) !== str(value)) onChange(volumeFile(typed));
  };
  return (
    <div data-field="file">
      <label htmlFor={id}>{t("stor.file")}</label>
      <input
        id={id}
        className={error ? "bad" : undefined}
        aria-invalid={error !== null}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        disabled={disabled}
        value={typed ?? str(value)}
        onChange={(e) => {
          onTyped(e.target.value);
          if (!whole) onChange(volumeFile(e.target.value));
        }}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") done();
        }}
      />
      <div id={`${id}-hint`} className={error ? "bk-hint bk-bad" : "bk-hint"}>
        {error ?? t("stor.file.hint")}
      </div>
    </div>
  );
}
