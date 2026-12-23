import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { pagePlace } from "../core/nav/rulesPage";
import { nodePlace } from "../core/nav/usualTab";
import { Button } from "../ui/Button";
import { planCardFor } from "./cardFor";
import { CARDS } from "./cards";
import { planOfStep } from "./sectionPlans";
import type { useOthers } from "./useOthers";

const NAMES = 3;

interface Props {
  others: ReturnType<typeof useOthers>;
  /** Рядом уже сказано «Не применено»: на ноутбуке полной фразе и имени места не хватает */
  also: boolean;
  onAll: () => void;
}
/** Правки других объектов и разделов — ссылками, и общий план. */
export function Others({ others: { units, steps, n, busy }, also, onAll }: Props) {
  const system = useSystem();
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const placeOf = (unit: Unit) => {
    const own = place.app === "rules" && planCardFor(system, unit, CARDS)?.rulesPage;
    return own ? pagePlace({ type: own, id: unit.uid }) : nodePlace(place, unit.uid);
  };
  const places = new Map<string, { name: string; to: Parameters<typeof go>[0] }>();
  for (const unit of units) places.set(unit.uid, { name: unit.name, to: placeOf(unit) });
  // Правки без объекта ведут к своей опции
  for (const step of steps) {
    const plan = planOfStep(step);
    const to = plan?.placeOfStep(step);
    if (plan && to && !places.has(step.owner)) places.set(step.owner, { name: t(plan.shared), to });
  }
  const list = [...places];
  return (
    <>
      <span className="sub bk-foot-text">
        {also ? t("card.unappliedAlso", { n }) : `${t("card.unappliedOther", { n })} —`}{" "}
        {list.slice(0, NAMES).map(([key, { name, to }], i) => (
          <span key={key}>
            {i > 0 && ", "}
            <button type="button" className="lk" onClick={() => go(to)}>
              «{name}»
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
