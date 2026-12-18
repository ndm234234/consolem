import { useCallback, useEffect, useState } from "react";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { Icon } from "../ui/Icon";
import { useFreeKeys } from "../ui/useFreeKeys";
import { setPicked, useTreeFilter, type Picked } from "./filter";
import { setFoundBusy, setFoundCount, setInTree } from "./foundCount";
import type { NodeRow } from "./rows";
import type { useFound } from "./useFound";

type Found = NonNullable<ReturnType<typeof useFound>>;
interface Props {
  found: Found;
  slice: string;
  onStep: (row: NodeRow) => void;
  onShow: (row: NodeRow) => void;
}
/** Сколько найдено и шаг по найденному: F3, Shift+F3. */
export function FoundBar({ found: { rows, hits, found }, slice, onStep, onShow }: Props) {
  const t = useT();
  const list = rows.filter((r, i) => hits.has(r.node.id) && rows.findIndex((x) => x.node.id === r.node.id) === i);
  // Счёт идёт с первого шага по этому отбору, а не с открытого объекта
  const key = useTreeFilter((s) => JSON.stringify([s.q, s.status, slice]));
  const [stepped, setStepped] = useState({ key: "", id: "" });
  const at = stepped.key === key ? list.findIndex((r) => r.node.id === stepped.id) : -1;
  const step = useCallback(
    (by: 1 | -1) => {
      const next = list[at < 0 ? (by > 0 ? 0 : list.length - 1) : (at + by + list.length) % list.length];
      if (!next) return;
      setStepped({ key, id: next.node.id });
      onStep(next);
      onShow(next);
    },
    [list, at, key, onStep, onShow],
  );
  useFreeKeys((e) => {
    if (e.key !== "F3" || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    step(e.shiftKey ? -1 : 1);
  });
  const q = useTreeFilter((s) => s.q);
  const picked = useTreeFilter((s) => s.picked);
  const n = hits.size;
  useEffect(() => {
    setFoundCount(n);
    return () => {
      setFoundCount(0);
    };
  }, [n]);
  const busy = found.isPending || found.isPlaceholderData;
  useEffect(() => {
    setFoundBusy(busy);
    return () => {
      setFoundBusy(false);
    };
  }, [busy]);
  const whole = found.isSuccess && !found.isPlaceholderData && !found.hasNextPage;
  useEffect(() => {
    setInTree(whole ? new Set([...hits.keys(), ...rows.map((r) => r.node.id)]) : null);
    return () => {
      setInTree(null);
    };
  }, [whole, hits, rows]);
  const text = picked
    ? t("tree.picked", { n })
    : found.isPending || found.isPlaceholderData
      ? t("tree.found.busy")
      : found.hasNextPage
        ? t("tree.found.more", { n })
        : t("tree.found.all", { n });
  const button = (by: 1 | -1) => {
    const label = t(by > 0 ? "tree.found.next" : "tree.found.prev");
    return (
      <button
        type="button"
        className="filt-step"
        disabled={!list.length}
        aria-label={label}
        title={label}
        onClick={() => {
          step(by);
        }}
      >
        <Icon name={by > 0 ? "chevron-right" : "chevron-left"} size={12} />
      </button>
    );
  };
  return (
    <>
      {picked && <PickedTag picked={picked} />}
      <div className="gear-tree-head">
        <div className="sq-wrap">
          <div className="filt-hint" id="filtHint" aria-live="polite">
            {q ? (
              <>
                <span className="filt-hint-t">
                  {at >= 0 && !found.isPlaceholderData
                    ? t(found.hasNextPage ? "tree.found.atMore" : "tree.found.at", { i: at + 1, n: list.length })
                    : text}
                </span>
                <span className="filt-steps">
                  {button(-1)}
                  {button(1)}
                </span>
              </>
            ) : (
              text
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** Что отобрал ассистент; крестик возвращает дерево. */
function PickedTag({ picked: { total, conditions } }: { picked: Picked }) {
  const t = useT();
  const label = [t("tree.pickedTag", { n: total }), ...conditions].join(" · ");
  return (
    <div className="filt-tags" style={{ padding: "8px 8px 0" }}>
      <span className="ftag">
        <span title={label}>{label}</span>
        <button
          type="button"
          aria-label={t("tree.pickedOff")}
          title={t("tree.pickedOff")}
          onClick={() => setPicked(null)}
        >
          <Icon name="x" size={14} />
        </button>
      </span>
    </div>
  );
}

/** Конец найденного: «Искать дальше», отказ или «Ничего не найдено». */
export function FoundEnd({ found: { hits, found, more } }: { found: Found }) {
  const t = useT();
  const problemText = useProblemText();
  const listed = useTreeFilter((s) => s.picked?.ids !== undefined);
  if (found.isPending) return null;
  const busy = found.isFetchingNextPage;
  if (found.hasNextPage || found.isFetchNextPageError)
    return (
      <button
        type="button"
        className={busy ? "n n-more" : "n n-more n-more-go"}
        onClick={() => {
          if (!found.isFetching) more();
        }}
      >
        <span className="tw" />
        <span className="nm sub">
          {busy
            ? t(listed ? "tree.found.load" : "tree.found.wait")
            : t(found.error ? "tree.unread" : listed ? "tree.found.show" : "tree.found.go")}
        </span>
      </button>
    );
  if (found.error) return <div className="sc sub">{problemText(found.error)}</div>;
  return hits.size ? null : <div className="sc sub">{t("tree.found.none")}</div>;
}
