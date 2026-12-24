import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { Icon } from "../ui/Icon";
import { clearSelection, showSelection, useSelection, useSelectionShown } from "./selection";

/** Под деревом: сколько отмечено. Открыта другая карточка — отсюда возвращаются к выборке. */
export function SelectionBar({ total, onAll }: { total: string; onAll: () => Promise<void> }) {
  const t = useT();
  const { limits } = useSystem();
  const n = useSelection((s) => s.ids.size);
  const shown = useSelectionShown();
  const checking = useSelection((s) => s.checking);
  const reading = useSelection((s) => s.reading.size > 0);
  const [busy, setBusy] = useState(false);
  if (!checking && n < 2) return null;
  const all = async () => {
    setBusy(true);
    await onAll();
    setBusy(false);
  };
  const peek = n > 1 && !shown;
  return (
    <div className={peek ? "sel-bar sel-peek" : "sel-bar"} id="selBar" role="toolbar" aria-label={t("tree.selection")}>
      <span className="sel-ic" aria-hidden="true">
        <Icon name="square-check" />
      </span>
      {peek ? (
        <button type="button" className="sel-back" title={t("bulk.backHint")} onClick={showSelection}>
          {t("bulk.back", { n })}
        </button>
      ) : (
        <span className="sel-cnt">
          {n > 0 ? (
            <FormattedMessage
              id="tree.selected"
              values={{ n, max: limits.selectMax, b: (x: ReactNode) => <b>{x}</b> }}
            />
          ) : (
            t(reading ? "common.loading" : "tree.selectHere")
          )}
        </span>
      )}
      <button type="button" className="lk lk-act" disabled={busy} onClick={() => void all()}>
        {busy ? t("common.loading") : `${t("bulk.markAll")} ${total}`.trimEnd()}
      </button>
      {n > 0 && (
        <button type="button" className="lk lk-act" onClick={clearSelection}>
          {t("bulk.unmark")}
        </button>
      )}
      <span className="sel-gap" />
      <button
        type="button"
        className="sel-close"
        aria-label={t("bulk.quit")}
        title={`${t("bulk.quit")} (Esc)`}
        onClick={clearSelection}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
