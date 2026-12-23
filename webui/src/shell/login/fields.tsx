import { useEffect, useId, useState, type ReactNode, type RefObject } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";

/** Подпись над полем, место под ошибку занято всегда: ошибка не двигает форму. */
export function Field({
  label,
  hint,
  error = null,
  children,
}: {
  label: string;
  hint?: string | undefined;
  error?: string | null;
  /** id поля и id пояснения к нему: ошибки или подсказки */
  children: (id: string, about: string | undefined) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="lg-f">
      <label htmlFor={id}>{label}</label>
      {children(id, error ? `${id}e` : hint && `${id}h`)}
      {hint && (
        <div id={`${id}h`} className="lg-hint">
          {hint}
        </div>
      )}
      <div id={`${id}e`} className="fld-err" role="alert">
        {error}
      </div>
    </div>
  );
}

const SHOW_MS = 30_000;
interface PasswordProps {
  id: string;
  describedBy?: string | undefined;
  value: string;
  autoComplete: "current-password" | "new-password" | "off";
  input?: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  onChange: (v: string) => void;
  /** Enter в поле — своё действие, а не отправка всей формы окна */
  onEnter?: () => void;
}
/** Пароль и «глаз»: пароль виден 30 секунд, как в клиенте Axxon One. */
export function PasswordInput({
  id,
  describedBy,
  value,
  autoComplete,
  input,
  autoFocus,
  readOnly,
  invalid,
  onChange,
  onEnter,
}: PasswordProps) {
  const t = useT();
  const [shown, setShown] = useState(false);
  // Caps Lock браузер сообщает только с нажатием клавиши
  const [caps, setCaps] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(false), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  const tip = t(shown ? "login.hide" : "login.show");
  return (
    <div className={caps ? "lg-pwd lg-capson" : "lg-pwd"}>
      <input
        ref={input}
        id={id}
        aria-describedby={describedBy}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        readOnly={readOnly}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          setCaps(e.getModifierState("CapsLock"));
          if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
        onBlur={() => setCaps(false)}
      />
      {/* Внутри поля, у «глаза»: метка не сдвигает форму */}
      {caps && (
        <span className="lg-caps" role="status">
          <Icon name="triangle-alert" size={12} />
          {t("login.caps")}
        </span>
      )}
      <button
        type="button"
        className="lg-eye"
        aria-label={tip}
        aria-pressed={shown}
        title={tip}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? "eye-off" : "eye"} size={16} />
      </button>
    </div>
  );
}

/** Ход «подключения» у домена. */
export function Connecting({ label }: { label?: string }) {
  const t = useT();
  return (
    <span className="lg-going">
      <span className="lg-spin" aria-hidden="true" />
      {label ?? t("login.connecting")}
    </span>
  );
}
