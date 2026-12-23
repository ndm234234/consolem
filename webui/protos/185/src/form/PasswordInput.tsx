import { useState } from "react";
import { useT } from "../core/i18n/I18n";
import { Icon } from "../ui/Icon";

interface Props {
  id: string;
  value: string;
  className?: string;
  disabled?: boolean | undefined;
  /** Знаки в пустом поле: у пароля, которого ещё нет, их не ставят */
  placeholder?: string;
  /** id подсказки под полем: программа чтения называет её вместе с полем */
  describedBy?: string;
  invalid?: boolean;
  onChange: (value: string) => void;
}
/** Пароль: по умолчанию скрыт, глаз показывает введённое. */
export function PasswordInput({
  id,
  value,
  className = "dev-pass-input",
  disabled,
  placeholder = "****",
  describedBy,
  invalid,
  onChange,
}: Props) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const label = t(shown ? "add.hidePassword" : "add.showPassword");
  return (
    <div className="dev-pass-wrap">
      <input
        id={id}
        className={className}
        type={shown ? "text" : "password"}
        autoComplete="new-password"
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className={shown ? "dev-pass-toggle on" : "dev-pass-toggle"}
        aria-pressed={shown}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={() => setShown(!shown)}
      >
        <Icon name="eye" />
      </button>
    </div>
  );
}
