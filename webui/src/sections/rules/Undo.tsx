import { createContext, use } from "react";
import { useT } from "../../core/i18n/I18n";
import { IconButton } from "./parts";

interface Steps {
  undo: (() => void) | null;
  redo: (() => void) | null;
}
/** Шаги назад и вперёд у правки открытого правила; null — их на странице нет */
export const UndoContext = createContext<Steps | null>(null);

/** «Отменить» и «Повторить» рядом с переключателем «Список / Схема». */
export function UndoButtons() {
  const t = useT();
  const steps = use(UndoContext);
  if (!steps) return null;
  const { undo, redo } = steps;
  return (
    <span className="rch-undo">
      <IconButton
        icon="undo-2"
        label={t("rules.undo.back")}
        tip={`${t(undo ? "rules.undo.back" : "rules.undo.backNo")} (Ctrl+Z)`}
        disabled={!undo}
        onClick={() => undo?.()}
      />
      <IconButton
        icon="redo-2"
        label={t("rules.undo.forward")}
        tip={`${t(redo ? "rules.undo.forward" : "rules.undo.forwardNo")} (Ctrl+Shift+Z)`}
        disabled={!redo}
        onClick={() => redo?.()}
      />
    </span>
  );
}
