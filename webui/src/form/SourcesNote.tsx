import { useState } from "react";
import type { SourceUnavailable } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import { Icon } from "../ui/Icon";
import { useNames } from "./RefField";

const WHAT = new Map<string, MessageKey>([
  ["server", "tree.source.server"],
  ["cluster", "tree.source.cluster"],
  ["domain", "tree.source.domain"],
  ["volume", "tree.source.volume"],
  ["archive", "tree.source.archive"],
]);

/** Часть источников не ответила: плашка со списком по кнопке. */
export function SourcesNote({ gone, text }: { gone: readonly SourceUnavailable[]; text: MessageKey }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const names = useNames(open ? gone.map((g) => g.id) : []);
  if (!gone.length) return null;
  return (
    <div className="nt bk-warn part-note" role="status">
      <Icon name="triangle-alert" />
      <div className="part-head">
        <span>{t(text)}</span>
        <button
          type="button"
          className="lk"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {t(open ? "common.hide" : "tree.unavailableWhat")}
        </button>
      </div>
      {open && (
        <ul className="part-list">
          {gone.map(({ what, id, reason }) => {
            const key = WHAT.get(what);
            return (
              <li key={`${what}${id}`}>
                {`${key ? t(key) : what} «${names.get(id) ?? id}»${reason ? `: ${reason}` : ""}`}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
