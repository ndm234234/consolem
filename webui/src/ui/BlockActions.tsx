import { useRef } from "react";
import { undoBlock, useBlockChanged, useBlockHeld } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { Button } from "./Button";
import "./block.css";

/** Справа в заголовке изменённого блока: «В плане» и «Отменить». Набранное с ошибкой в план не идёт — только «Отменить». */
export function BlockActions({ block }: { block: BlockRef | null }) {
  const t = useT();
  const ref = useRef<HTMLSpanElement>(null);
  const changed = useBlockChanged(block);
  const held = useBlockHeld(block);
  if (!block) return null;
  return (
    <span className="blk-acts" ref={ref}>
      {changed && <span className="blk-plan">{t("block.inPlan")}</span>}
      {(changed || held) && (
        <Button
          small
          title={t("block.undoHint")}
          onClick={() => {
            // Кнопка исчезнет вместе с фокусом: он остаётся у блока, его имя прочтёт диктор
            ref.current?.closest<HTMLElement>("section")?.focus({ preventScroll: true });
            undoBlock(block);
          }}
        >
          {t("common.undo")}
        </Button>
      )}
    </span>
  );
}
