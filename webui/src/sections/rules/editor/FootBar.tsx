import { useEffect } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import type { Change } from "../changes";
import { view } from "../view";

interface Props {
  name: string;
  changes: readonly Change[];
  onReset: () => void;
  onPlan: () => void;
}
const SHOWN = 2;
/** Полоса под правкой правила и нового задания: сколько изменено, сброс и план. */
export function FootBar({ name, changes, onReset, onPlan }: Props) {
  const t = useT();
  const n = changes.length;
  const unapplied = JSON.stringify({ name, changes });
  useEffect(() => {
    view.setState({ unapplied: JSON.parse(unapplied) as ReturnType<typeof view.getState>["unapplied"] });
  }, [unapplied]);
  return (
    <div className="main-actions bk-foot card-foot">
      <span className="sub bk-foot-text">
        {t("rules.unapplied")}: <b>{n}</b>{" "}
        {`${t("rules.changesN", { n })} — ${changes
          .slice(0, SHOWN)
          .map((c) => c.label)
          .join(", ")}${n > SHOWN ? "…" : ""}`}
      </span>
      <span className="tfoot-gap" />
      <Button
        small
        onClick={() => {
          onReset();
          toast(t("rules.draftReset"));
        }}
      >
        {t("common.reset")}
      </Button>
      <Button small primary onClick={onPlan}>
        {t("card.showPlan", { n })}
      </Button>
    </div>
  );
}
