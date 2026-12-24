import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { resetChange } from "./draft";
import { opsOf, type Target } from "./plan";

interface Props {
  /** Сколько объектов правка касается */
  n: number;
  steps: ReadonlyMap<string, readonly Target[]>;
  /** Отмеченное ещё читается: плана пока нет */
  waits: boolean;
  onPlan: () => void;
}
/** Подвал выборки: сколько изменится, «Сбросить» и план. */
export function Foot({ n, steps, waits, onPlan }: Props) {
  const t = useT();
  const count = steps.size;
  return (
    <div className="main-actions bk-foot" id="bulkFoot">
      <span className="sub bk-foot-text">
        {count ? t("bulk.changed", { count, ops: opsOf(steps), n }) : t("bulk.unchanged")}
      </span>
      <span className="tfoot-gap" />
      <Button small disabled={!count} onClick={resetChange}>
        {t("common.reset")}
      </Button>
      <Button
        small
        primary
        disabled={!count}
        busy={waits && count > 0}
        title={waits && count ? t("bulk.waits") : undefined}
        onClick={onPlan}
      >
        {count ? t("card.showPlan", { n: count }) : t("bulk.showPlan")}
      </Button>
    </div>
  );
}
