import { Fragment } from "react";
import { FormattedMessage } from "react-intl";
import type { ReactNode } from "react";
import { keyOf, planBlocks, showBlock, useHeldBlocks } from "../core/draft/blocks";
import { useT } from "../core/i18n/I18n";
import { useNav } from "../core/nav/nav";
import { Button } from "../ui/Button";
import "../ui/block.css";

const NAMES = 4;

/** Под карточкой: в каких блоках правки не в плане. */
export function HeldFoot({ uid }: { uid: string }) {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const blocks = useHeldBlocks(uid);
  const n = blocks.length;
  if (!n) return null;
  return (
    <div className="blk-foot" role="status">
      <span className="sub">
        <FormattedMessage id="block.held" values={{ n, b: (x: ReactNode) => <b>{x}</b> }} /> —{" "}
        {blocks.slice(0, NAMES).map((block, i) => (
          <Fragment key={keyOf(block)}>
            {i > 0 && ", "}
            <button
              type="button"
              className="lk"
              onClick={() => {
                if (place.tab !== block.tab) go({ ...place, app: "hw", node: uid, tab: block.tab });
                showBlock(block);
              }}
            >
              {block.title}
            </button>
          </Fragment>
        ))}
        {n > NAMES && ` ${t("card.andMore", { n: n - NAMES })}`}
      </span>
      <Button small onClick={() => planBlocks(blocks)}>
        {t(n > 1 ? "block.addAll" : "sections.toPlan")}
      </Button>
    </div>
  );
}
