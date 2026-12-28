import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage } from "react-intl";
import type { ReactNode } from "react";
import { draftRows, type Draft } from "../core/draft/draft";
import { anySending, cardUids, openDrafts, pageSteps, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { planCardFor } from "./cardFor";
import { CARDS } from "./cards";
import { unitQuery } from "../core/units/queries";
import { busyOf, isDone, useQueue } from "../core/ops/queue";
import { usePageInvalid } from "../subsystem/openPage";
import { Button } from "../ui/Button";
import { Others } from "./Others";
import { PlanDialog } from "./PlanDialog";
import { useNamed, usePlanSubject } from "./planSubject";
import { useClearPlan } from "./useClearPlan";
import { useOthers } from "./useOthers";
import { usePlanSteps } from "./usePlanSteps";
import { useFieldName, usePlanLines } from "./useRowText";

const LABELS = 2;

/** Под карточкой: что не применено у её объекта и у других. */
export function CardFoot({ uid }: { uid: string }) {
  const t = useT();
  const system = useSystem();
  const state = useDrafts((s) => s);
  const { steps, sending, accepted } = state;
  // Принятое сервером применять не нужно: о нём говорит пометка над карточкой
  const drafts = openDrafts(state);
  // Слова сброса — карточки страницы, даже если правки только у вложенных (поддетекторы у детектора)
  const page = useQuery(unitQuery(uid)).data;
  const fieldName = useFieldName();
  const linesOf = usePlanLines();
  const labelsOf = (d: Draft) =>
    linesOf(d.base, draftRows(d, accepted[d.base.uid])).map(({ row, own }) => {
      const field = own?.label ?? fieldName(d.base, row.path);
      const { name } = d.base;
      if (d.base.uid === uid || own?.whole) return field;
      return row.path[0] === "folders" ? t("plan.innerFolders", { name }) : t("plan.inner", { name, field });
    });
  const clear = useClearPlan();
  const invalid = usePageInvalid();
  const job = useQueue((s) => s.job);
  const [plan, setPlan] = useState<"own" | "all" | null>(null);
  const own = cardUids(drafts, uid);
  const mine = pageSteps(steps, uid);
  const others = useOthers(own);
  const moved = usePlanSubject(uid);
  const named = useNamed();
  const more = usePlanSteps(Object.values(drafts).filter((d) => own.includes(d.base.uid)));
  const labels = [
    ...own.flatMap((id) => {
      const draft = drafts[id];
      return draft ? labelsOf(draft) : [];
    }),
    ...mine.map((s) => s.label),
    ...more.map((s) => s.label),
  ];
  const n = labels.length;
  if (!n && !others.n && !plan) return null;
  // Операция прошла, а объект ещё перечитывают: план считался бы по прежней базе
  const settling = anySending(sending, own);
  const here = busyOf(job).has(uid);
  const running = job !== null && !isDone(job);
  const busy = running || settling;
  const why = here ? "card.planBusyHere" : running ? "card.planBusy" : "card.planSettling";
  return (
    <div className="main-actions bk-foot card-foot" id="cardFoot">
      {n > 0 && (
        <span className="sub bk-foot-text">
          <FormattedMessage id="card.unapplied" values={{ n, b: (x: ReactNode) => <b>{x}</b> }} /> —{" "}
          {labels.slice(0, LABELS).join(", ")}
          {n > LABELS && "…"}
        </span>
      )}
      {others.n > 0 && <Others others={others} also={n > 0} onAll={() => setPlan("all")} />}
      {n > 0 && (
        <>
          <span className="tfoot-gap" />
          <Button
            small
            onClick={() => {
              const base = page ?? drafts[uid]?.base;
              // С именем: «Вернуть» другого объекта остаётся в своём уведомлении
              const what = t((base && planCardFor(system, base, CARDS)?.planDropped) || "card.dropped");
              const names = named(moved.length ? moved : base ? [base] : []);
              clear(uid, names ? t("card.droppedOf", { what, names }) : what);
            }}
          >
            {t("common.reset")}
          </Button>
          <Button
            small
            primary
            busy={busy}
            disabled={invalid}
            title={busy ? t(why) : invalid ? t("page.invalid") : undefined}
            onClick={() => setPlan("own")}
          >
            {t("card.showPlan", { n })}
          </Button>
        </>
      )}
      {plan && <PlanDialog {...(plan === "own" && { uid })} onClose={() => setPlan(null)} />}
    </div>
  );
}
