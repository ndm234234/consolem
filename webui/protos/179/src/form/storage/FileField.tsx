import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { fileProblem, str, volumeFile } from "./volume";

interface Props {
  value: unknown;
  /** Хранилище, чей том уже занял этот файл */
  owner: (file: string) => string | null;
  /** Имя с ошибкой не отдавать: в план оно не идёт */
  strict: boolean;
  onChange: (file: string) => void;
}
/** Имя файла тома. Расширение .afs консоль добавляет сама. */
export function FileField({ value, owner, strict, onChange }: Props) {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const file = typed === null ? str(value) : volumeFile(typed);
  const name = owner(file);
  const problem = fileProblem(file);
  const error = problem ? t(`stor.file.${problem}`) : name === null ? null : t("stor.file.taken", { name });
  return (
    <div data-field="file">
      <label htmlFor={id}>{t("stor.file")}</label>
      <input
        id={id}
        className={error ? "bad" : undefined}
        aria-invalid={error !== null}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        value={typed ?? file}
        onChange={(e) => {
          setTyped(e.target.value);
          const next = volumeFile(e.target.value);
          if (!strict || (!fileProblem(next) && owner(next) === null)) onChange(next);
        }}
        // Имя с ошибкой остаётся в поле, пока его не исправят
        onBlur={() => !error && setTyped(null)}
      />
      <div id={`${id}-hint`} className={error ? "bk-hint bk-bad" : "bk-hint"}>
        {error ?? t("stor.file.hint")}
      </div>
    </div>
  );
}
