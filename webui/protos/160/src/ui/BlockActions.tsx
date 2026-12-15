import { useRef } from "react";
import { undoBlock, useBlockChanged } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { Button } from "./Button";
import "./block.css";

/** Справа в заголовке изменённого блока: «В плане» и «Отменить». */
export function BlockActions({ block }: { block: BlockRef | null }) {
  const t = useT();
  const ref = useRef<HTMLSpanElement>(null);
  const changed = useBlockChanged(block);
  if (!block) return null;
  return (
    <span className="blk-acts" ref={ref} tabIndex={-1}>
      {changed && (
        <>
          <span className="blk-plan">{t("block.inPlan")}</span>
          <Button
            small
            title={t("block.undoHint")}
            onClick={() => {
              // Кнопка исчезнет вместе с фокусом: он остаётся в заголовке блока
              ref.current?.focus({ preventScroll: true });
              undoBlock(block);
            }}
          >
            {t("common.undo")}
          </Button>
        </>
      )}
    </span>
  );
}
