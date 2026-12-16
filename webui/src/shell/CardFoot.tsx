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
import { useNav } from "../core/nav/nav";
import { unitQuery } from "../core/units/queries";
import { pagePlace } from "../core/nav/rulesPage";
import type { Unit } from "../core/api/gen/contract.schemas";
import { nodePlace } from "../core/nav/usualTab";
import { busyOf, isDone, useQueue } from "../core/ops/queue";
import { usePageInvalid } from "../subsystem/openPage";
import { Button } from "../ui/Button";
import { PlanDialog } from "./PlanDialog";
import { useClearPlan } from "./useClearPlan";
import { usePlanSteps } from "./usePlanSteps";
import { useFieldName, usePlanLines } from "./useRowText";

const LABELS = 2;
const NAMES = 3;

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
  if (!n && !others.length && !plan) return null;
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
      {others.length > 0 && (
        <Others
          list={others.map((d) => d.base)}
          n={others.flatMap(labelsOf).length + more.filter((s) => !own.includes(s.owner)).length}
          busy={anySending(sending, Object.keys(drafts))}
          onAll={() => setPlan("all")}
        />
      )}
      {n > 0 && (
        <>
          <span className="tfoot-gap" />
          <Button
            small
            onClick={() => {
              const base = page ?? drafts[uid]?.base;
              // С именем: «Вернуть» другого объекта остаётся в своём уведомлении
              const what = t((base && planCardFor(system, base, CARDS)?.planDropped) || "card.dropped");
              clear(uid, base ? t("card.droppedOf", { what, name: base.name }) : what);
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

interface OthersProps {
  list: readonly Unit[];
  n: number;
  /** Чьи-то правки ещё применяют */
  busy: boolean;
  onAll: () => void;
}
/** Другие объекты с правками — ссылками. */
function Others({ list, n, busy, onAll }: OthersProps) {
  const system = useSystem();
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const placeOf = (unit: Unit) => {
    const own = place.app === "rules" && planCardFor(system, unit, CARDS)?.rulesPage;
    return own ? pagePlace({ type: own, id: unit.uid }) : nodePlace(place, unit.uid);
  };
  return (
    <>
      <span className="sub bk-foot-text">
        {t("card.unappliedOther", { n })} —{" "}
        {list.slice(0, NAMES).map((base, i) => (
          <span key={base.uid}>
            {i > 0 && ", "}
            <button type="button" className="lk" onClick={() => go(placeOf(base))}>
              «{base.name}»
            </button>
          </span>
        ))}
        {list.length > NAMES && ` ${t("card.andMore", { n: list.length - NAMES })}`}
      </span>
      <Button small busy={busy} title={busy ? t("card.planSettling") : undefined} onClick={onAll}>
        {t("card.showAllPlan")}
      </Button>
    </>
  );
}
