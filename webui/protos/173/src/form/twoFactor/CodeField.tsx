import { useId, type RefObject } from "react";
import { useT } from "../../core/i18n/I18n";

export const CODE_LENGTH = 6;
interface Props {
  value: string;
  error: string | null;
  input: RefObject<HTMLInputElement | null>;
  onChange: (code: string) => void;
}
/** «Код из приложения»: 6 цифр. Место под ошибку занято всегда. */
export function CodeField({ value, error, input, onChange }: Props) {
  const t = useT();
  const id = useId();
  return (
    <div className="tfa-field">
      <label htmlFor={id}>{t("twoFactor.code")}</label>
      <input
        ref={input}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        className={error ? "bad" : undefined}
        aria-invalid={error !== null}
        aria-describedby={`${id}-why`}
        value={value}
        // Приложение показывает код с пробелом посередине
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
      />
      <div id={`${id}-why`} className="tfa-why" role="alert">
        {error}
      </div>
    </div>
  );
}
