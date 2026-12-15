import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useReference } from "../queries";

/** Откуда система возьмёт значение поля при запуске (RuleRunWork.paramsFrom) — словами. Источника нет — пусто. */
export function useSourceText() {
  const t = useT();
  const text = useText();
  const vars = useReference()?.templateVars ?? [];
  return (name: string | undefined) => {
    if (name === undefined) return "";
    const known = vars.find((v) => v.name === name);
    return t("rules.work.source", { name: text(known?.label) || name });
  };
}
