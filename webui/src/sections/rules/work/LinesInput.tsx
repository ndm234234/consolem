import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";

const split = (text: string, unique: boolean) => {
  const list = text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  return unique ? [...new Set(list)] : list;
};

interface Props {
  id: string;
  value: readonly string[];
  /** Значение нужно или система его не приняла */
  bad: boolean;
  /** Одно и то же дважды не нужно */
  unique?: boolean;
  onChange: (value: string[]) => void;
}
/** Список значений, каждое — на своей строке: запятая бывает и внутри значения. Набранное живёт здесь. */
export function LinesInput({ id, value, bad, unique = false, onChange }: Props) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  // «Сбросить» меняет значения снаружи: тогда верен список, а не набранное
  const text = typed !== null && split(typed, unique).join("\n") === value.join("\n") ? typed : value.join("\n");
  // Значение само занимает несколько строк: правка разрезала бы его
  const whole = value.some((x) => x.includes("\n"));
  return (
    <>
      <textarea
        id={id}
        className={bad ? "wk-lines bad sf-bad" : "wk-lines"}
        aria-invalid={bad || undefined}
        aria-describedby={whole ? `${id}w` : undefined}
        readOnly={whole}
        rows={Math.min(8, Math.max(2, text.split("\n").length))}
        placeholder={t("work.lines")}
        value={text}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(split(e.target.value, unique));
        }}
      />
      {whole && (
        <small className="sub" id={`${id}w`}>
          {t("work.linesWhole")}
        </small>
      )}
    </>
  );
}
