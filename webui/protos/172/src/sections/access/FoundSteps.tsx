import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { useFreeKeys } from "../../ui/useFreeKeys";

interface Props {
  n: number;
  /** Какой результат открыт; −1 — ещё ни один */
  at: number;
  onStep: (to: number) => void;
}
/** Сколько строк дерева нашёл поиск и шаг по ним: F3, Shift+F3. */
export function FoundSteps({ n, at, onStep }: Props) {
  const t = useT();
  const step = (by: 1 | -1) => {
    if (n) onStep(at < 0 ? (by > 0 ? 0 : n - 1) : (at + by + n) % n);
  };
  useFreeKeys((e) => {
    if (e.key !== "F3" || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    step(e.shiftKey ? -1 : 1);
  });
  const button = (by: 1 | -1) => {
    const label = t(by > 0 ? "tree.found.next" : "tree.found.prev");
    return (
      <button
        type="button"
        className="filt-step"
        disabled={!n}
        aria-label={label}
        title={label}
        onClick={() => step(by)}
      >
        <Icon name={by > 0 ? "chevron-right" : "chevron-left"} size={12} />
      </button>
    );
  };
  return (
    <div className="gear-tree-head">
      <div className="sq-wrap">
        <div className="filt-hint" id="filtHint" aria-live="polite">
          <span className="filt-hint-t">
            {at >= 0 ? t("tree.found.at", { i: at + 1, n }) : t("tree.found.all", { n })}
          </span>
          <span className="filt-steps">
            {button(-1)}
            {button(1)}
          </span>
        </div>
      </div>
    </div>
  );
}
