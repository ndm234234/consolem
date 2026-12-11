import { useId } from "react";
import type { RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { containsOf, phraseOf, wordsOf } from "../../../form/rules/contains";
import { useUnitsOf } from "../useUnitsOf";
import { CommitInput, type FieldProps } from "./EventField";

/** Слова источников событий: у выбранного источника — его, иначе всех. */
function useSourceWords(target: RuleTarget | null) {
  const { units } = useUnitsOf({ kinds: ["eventsrc"] });
  const first = target?.include.length === 1 ? target.include[0] : undefined;
  const only = first && first.area === undefined ? first.uid : "";
  const from = units.some((u) => u.uid === only) ? units.filter((u) => u.uid === only) : units;
  const list = from.flatMap((u) => {
    const said = u.properties["words"];
    return Array.isArray(said) ? said.flatMap((w: unknown) => (isMsg(w) ? [w.msg] : [])) : [];
  });
  return [...new Set(list)];
}
const isMsg = (w: unknown): w is { msg: string } =>
  typeof w === "object" && w !== null && "msg" in w && typeof w.msg === "string" && w.msg !== "";

/**
 * «Текст содержит»: слова в {…} — каждое должно быть в тексте; без скобок — вся фраза.
 * Форма пишет список слов {contains: […]} (контракт 0.75.0). Подсказки — слова источника.
 */
export function ContainsField({ field, match, words, onChange, target }: FieldProps & { target: RuleTarget | null }) {
  const t = useT();
  const id = useId();
  const known = useSourceWords(target);
  const label = t("rules.mf.line");
  const now = containsOf(match[field.name]);
  const error = words.fields.error(field, match);
  return (
    <>
      <div className="rl-f rl-fn rl-params">
        <span className="rl-lb">{label}</span>
        <CommitInput
          type="text"
          list={id}
          aria-label={label}
          placeholder={known
            .slice(0, 2)
            .map((w) => `{${w}}`)
            .join(" ")}
          value={now ? phraseOf(now) : ""}
          onCommit={(typed) => onChange(typed.trim() ? { contains: wordsOf(typed) } : undefined)}
        />
        <datalist id={id}>
          {known.map((w) => (
            <option key={w} value={`{${w}}`} />
          ))}
        </datalist>
        {error && (
          <div className="sub rl-err" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="sub rl-cond-sub">{t("rules.mf.lineHint")}</div>
    </>
  );
}
