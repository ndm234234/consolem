import { useRef } from "react";
import { planBlocks, undoBlock, unplanBlock, useBlockState } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { Button } from "./Button";
import "./block.css";

/** Справа в заголовке блока: «Отменить» и «Добавить в план», пока правка не в плане; потом — «В плане». */
export function BlockActions({ block, onUndo }: { block: BlockRef | null; onUndo?: (() => void) | undefined }) {
  const t = useT();
  const ref = useRef<HTMLSpanElement>(null);
  const { held, planned } = useBlockState(block);
  if (!block || (!held && !planned)) return null;
  // Кнопка исчезнет вместе с фокусом: он остаётся в заголовке блока
  const run = (action: () => void) => () => {
    ref.current?.focus({ preventScroll: true });
    action();
  };
  const back = (action: (block: BlockRef) => void) =>
    run(() => {
      action(block);
      onUndo?.();
    });
  return (
    <span className="blk-acts" ref={ref} tabIndex={-1}>
      {planned && (
        <span className="blk-plan" role="status">
          {t("block.inPlan")}
        </span>
      )}
      {held ? (
        <>
          <Button key="undo" small onClick={back(undoBlock)}>
            {t("common.undo")}
          </Button>
          <Button key="plan" small primary onClick={run(() => planBlocks([block]))}>
            {t("sections.toPlan")}
          </Button>
        </>
      ) : (
        <Button key="unplan" small title={t("block.unplanHint")} onClick={back(unplanBlock)}>
          {t("block.unplan")}
        </Button>
      )}
    </span>
  );
}
