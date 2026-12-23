import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { draftRows } from "../core/draft/draft";
import { anySending, openDrafts, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import type { SectionPlan } from "../core/kinds/section";
import { isDone, useQueue } from "../core/ops/queue";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Others } from "./Others";
import { PlanDialog } from "./PlanDialog";
import { useClearPlan } from "./useClearPlan";
import { useOthers } from "./useOthers";
import { useFieldName, usePlanLines } from "./useRowText";

const LABELS = 3;

/** Под разделом, который правит через план: что не применено на всех его страницах. */
export function SectionFoot({ plan }: { plan: SectionPlan }) {
  const t = useT();
  const state = useDrafts((s) => s);
  const owners = plan.useOwners();
  const problem = plan.useProblem();
  const fieldName = useFieldName();
  const linesOf = usePlanLines();
  const clear = useClearPlan();
  const running = useQueue((s) => s.job !== null && !isDone(s.job));
  // Окно держит своих владельцев: пока оно открыто, правки уходят из черновика
  const [shown, setShown] = useState<readonly string[] | "all" | null>(null);
  const others = useOthers(owners);
  const drafts = openDrafts(state);
  const labels = owners.flatMap((id) => {
    const draft = drafts[id];
    const rows = draft ? linesOf(draft.base, draftRows(draft, state.accepted[id])) : [];
    return [
      ...rows.map(({ row, own }) => own?.label ?? (draft ? fieldName(draft.base, row.path) : "")),
      ...(state.steps[id] ?? []).map((s) => s.label),
    ];
  });
  const n = labels.length;
  // Одна опция в нескольких доменах — одно название
  const names = [...new Set(labels)];
  if (!n && !others.n && problem === null && !shown) return null;
  const has = n > 0 || problem !== null;
  const settling = anySending(state.sending, owners);
  const busy = running || settling;
  return (
    <div className="main-actions bk-foot card-foot" id="cardFoot">
      {problem !== null ? (
        <span className="xp-ferr" role="alert">
          <Icon name="triangle-alert" size={14} /> <span className="bk-foot-text">{problem}</span>
        </span>
      ) : n > 0 ? (
        <span className="sub bk-foot-text">
          <FormattedMessage id="card.unapplied" values={{ n, b: (x: ReactNode) => <b>{x}</b> }} /> —{" "}
          {names.slice(0, LABELS).join(", ")}
          {names.length > LABELS && "…"}
        </span>
      ) : null}
      {others.n > 0 && <Others others={others} also={has} onAll={() => setShown("all")} />}
      {has && (
        <>
          <span className="tfoot-gap" />
          <Button
            small
            onClick={() => {
              plan.forget();
              clear(owners, t(plan.dropped));
            }}
          >
            {t("common.reset")}
          </Button>
          <Button
            small
            primary
            busy={busy}
            disabled={problem !== null || !n}
            title={busy ? t(running ? "card.planBusy" : "card.planSettling") : (problem ?? undefined)}
            onClick={() => setShown(owners)}
          >
            {t("card.showPlan", { n })}
          </Button>
        </>
      )}
      {shown && (
        <PlanDialog {...(shown !== "all" && { section: { plan, owners: shown } })} onClose={() => setShown(null)} />
      )}
    </div>
  );
}
