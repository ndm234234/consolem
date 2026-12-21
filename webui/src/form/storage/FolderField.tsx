import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { BrowseButton } from "../files/BrowseButton";
import type { FilesProps } from "../files/ServerFiles";

interface Props extends Pick<FilesProps, "source" | "moreTypes" | "allowNew" | "login" | "refuse"> {
  label: MessageKey;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string | undefined;
  hint?: MessageKey;
  /** Чего консоль о папке не знает: выбрать её можно */
  warn?: MessageKey | undefined;
  placeholder?: string;
  value: string;
  mode?: FilesProps["mode"];
  type?: FilesProps["type"];
  disabled?: boolean;
  /** С чего начать «Обзор…», пока путь пуст */
  start?: string;
  onChange: FilesProps["onPick"];
}
/** Путь к папке или файлу на сервере, к папке NAS. */
export function FolderField({
  label,
  field,
  hint,
  warn,
  placeholder,
  value,
  start = "",
  mode = "folder",
  disabled,
  onChange,
  ...files
}: Props) {
  const t = useT();
  const id = useId();
  const error = files.refuse?.(value);
  const login = files.login ?? { login: "", password: "" };
  return (
    <div data-field={field}>
      <label htmlFor={id}>{t(label)}</label>
      <div className="gb-in">
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value, login)}
        />
        {!disabled && <BrowseButton {...files} mode={mode} start={value.trim() || start} onPick={onChange} />}
      </div>
      {hint && <div className="bk-hint">{t(hint)}</div>}
      {(error || warn) && <div className="bk-hint bk-bad">{error ?? (warn && t(warn))}</div>}
    </div>
  );
}
