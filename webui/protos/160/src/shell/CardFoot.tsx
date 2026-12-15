import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage } from "react-intl";
import type { ReactNode } from "react";
import { draftRows, type Draft } from "../core/draft/draft";
import {
  cardUids,
  dropPlanned,
  dropSteps,
  pageSteps,
  plannedDrafts,
  plannedSteps,
  useDrafts,
} from "../core/draft/drafts";
import { HeldFoot } from "./HeldFoot";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { unitQuery } from "../core/units/queries";
import { nodePlace } from "../core/nav/usualTab";
import { busyOf, hush, isDone, useQueue } from "../core/ops/queue";
import { usePageInvalid } from "../subsystem/openPage";
import { Button } from "../ui/Button";
import { toast } from "../ui/toasts";
import { planCardFor } from "./cardFor";
import { CARDS } from "./cards";
import { PlanDialog } from "./PlanDialog";
import { usePlanSteps } from "./usePlanSteps";
import { useFieldName, usePlanLines } from "./useRowText";

const LABELS = 2;
const NAMES = 3;

/** Под карточкой: что не применено у её объекта и у других. */
export function CardFoot({ uid }: { uid: string }) {
  const t = useT();
  const state = useDrafts((s) => s);
  // В подвале — план; то, что ждёт в блоках, — строкой выше
  const drafts = plannedDrafts(state.drafts);
  const { steps } = state;
  const system = useSystem();
  // Слова сброса — карточки страницы, даже если правки только у вложенных (поддетекторы у детектора)
  const page = useQuery(unitQuery(uid)).data;
  const fieldName = useFieldName();
  const linesOf = usePlanLines();
  const labelsOf = (d: Draft) =>
    linesOf(d.base, draftRows(d)).map(({ row, own }) => {
      const field = own?.label ?? fieldName(d.base, row.path);
      const { name } = d.base;
      if (d.base.uid === uid || own?.whole) return field;
      return row.path[0] === "folders" ? t("plan.innerFolders", { name }) : t("plan.inner", { name, field });
    });
  const invalid = usePageInvalid();
  const job = useQueue((s) => s.job);
  const [plan, setPlan] = useState<"own" | "all" | null>(null);
  const own = cardUids(drafts, uid);
  const mine = plannedSteps(pageSteps(steps, uid));
  const more = usePlanSteps(Object.values(drafts));
  const labels = [
    ...own.flatMap((id) => {
      const draft = drafts[id];
      return draft ? labelsOf(draft) : [];
    }),
    ...mine.map((s) => s.label),
    ...more.filter((s) => own.includes(s.owner)).map((s) => s.label),
  ];
  const n = labels.length;
  const others = Object.values(drafts).filter((d) => !own.includes(d.base.uid));
  if (!n && !others.length && !plan) return <HeldFoot uid={uid} />;
  const here = busyOf(job).has(uid);
  const busy = job !== null && !isDone(job);
  return (
    <>
      <HeldFoot uid={uid} />
      <div className="main-actions bk-foot card-foot" id="cardFoot">
        {n > 0 && (
          <span className="sub bk-foot-text">
            <FormattedMessage id="card.unapplied" values={{ n, b: (x: ReactNode) => <b>{x}</b> }} /> —{" "}
            {labels.slice(0, LABELS).join(", ")}
            {n > LABELS && "…"}
          </span>
        )}
        {others.length > 0 && (
          <Others
            list={others.map((d) => d.base)}
            n={others.flatMap(labelsOf).length + more.filter((s) => !own.includes(s.owner)).length}
            onAll={() => setPlan("all")}
          />
        )}
        {n > 0 && (
          <>
            <span className="tfoot-gap" />
            <Button
              small
              onClick={() => {
                // Только план: правки, которые ждут в блоках, остаются там
                for (const id of [uid, ...own]) dropPlanned(id);
                dropSteps(mine);
                hush(uid);
                const base = page ?? drafts[uid]?.base;
                toast(t((base && planCardFor(system, base, CARDS)?.planDropped) || "card.dropped"));
              }}
            >
              {t("common.reset")}
            </Button>
            <Button
              small
              primary
              busy={busy}
              disabled={invalid}
              title={busy ? t(here ? "card.planBusyHere" : "card.planBusy") : invalid ? t("page.invalid") : undefined}
              onClick={() => setPlan("own")}
            >
              {t("card.showPlan", { n })}
            </Button>
          </>
        )}
        {plan && <PlanDialog {...(plan === "own" && { uid })} onClose={() => setPlan(null)} />}
      </div>
    </>
  );
}

/** Другие объекты с правками — ссылками. */
function Others({ list, n, onAll }: { list: readonly { uid: string; name: string }[]; n: number; onAll: () => void }) {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  return (
    <>
      <span className="sub bk-foot-text">
        {t("card.unappliedOther", { n })} —{" "}
        {list.slice(0, NAMES).map(({ uid, name }, i) => (
          <span key={uid}>
            {i > 0 && ", "}
            <button type="button" className="lk" onClick={() => go(nodePlace(place, uid))}>
              «{name}»
            </button>
          </span>
        ))}
        {list.length > NAMES && ` ${t("card.andMore", { n: list.length - NAMES })}`}
      </span>
      <Button small onClick={onAll}>
        {t("card.showAllPlan")}
      </Button>
    </>
  );
}
