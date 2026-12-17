import { useId, type KeyboardEvent } from "react";
import { useT } from "../../core/i18n/I18n";
import type { FileType } from "./ServerFiles";

interface Props {
  mode: "folder" | "file";
  value: string;
  types: readonly FileType[];
  /** Номер типа, файлы которого видны; null — все */
  shown: number | null;
  error: string | null;
  /** Имя, которое создаст сервер */
  fresh: string | undefined;
  onChange: (value: string) => void;
  onShow: (type: number | null) => void;
  onEnter: (e: KeyboardEvent) => void;
}
/** Выбранный путь и тип файла. */
export function FileField({ mode, value, types, shown, error, fresh, onChange, onShow, onEnter }: Props) {
  const t = useT();
  const id = useId();
  const file = mode === "file";
  return (
    <div className="sp-fld">
      <div className="sp-name">
        <label htmlFor={id}>{t(file ? "files.name.file" : "files.name.folder")}</label>
        <input
          id={id}
          className="sp-nin"
          autoComplete="off"
          title={value}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter(e);
          }}
        />
      </div>
      {file && types.length > 0 && (
        <div className="sp-ty">
          <label htmlFor={`${id}t`}>{t("files.type")}</label>
          <select
            id={`${id}t`}
            value={shown ?? "all"}
            onChange={(e) => onShow(e.target.value === "all" ? null : Number(e.target.value))}
          >
            {types.map((type, i) => (
              <option key={type.label} value={i}>
                {t(type.label)}
              </option>
            ))}
            <option value="all">{t("files.allTypes")}</option>
          </select>
        </div>
      )}
      <div className={error ? "bk-hint sp-hint bk-bad" : "bk-hint sp-hint"}>
        {error ?? (fresh !== undefined && t(file ? "files.willMake.file" : "files.willMake.folder", { name: fresh }))}
      </div>
    </div>
  );
}
