import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { CopyWizard, type CopyAt } from "../../../form/CopyWizard";
import { Picker, type Picked } from "./Picker";
import { firstGroups, groupsOf, type GroupId } from "./plan";
import { PlanWindow } from "./PlanWindow";
import { useActionPlan } from "./usePlan";
import { usePlanning } from "./usePlanning";
import { useRecipients } from "./useRecipients";

interface Props {
  unit: Unit;
  camera: Unit | null;
  /** Имя сервера детектора */
  server: string;
  onClose: () => void;
}
/** «Применить к другим…»: что копировать и каким детекторам. */
export function CopyWindow({ unit, camera, server, onClose }: Props) {
  const t = useT();
  const { limits } = useSystem();
  const { copyPlan } = useActionPlan();
  const planning = usePlanning();
  const [groups, setGroups] = useState<ReadonlySet<GroupId>>(() => firstGroups(unit.properties));
  const [picked, setPicked] = useState<Picked>(new Map());
  const [at, setAt] = useState<CopyAt>("what");
  const recipients = useRecipients(unit, true);

  const builtin = unit.properties["builtin"] === true;
  const n = picked.size;
  const toggle = (id: GroupId, on: boolean) => {
    const next = new Set(groups);
    if (on) next.add(id);
    else next.delete(id);
    setGroups(next);
  };
  const plan = () => void planning.start(n, (watch) => copyPlan(unit, groups, [...picked.values()], watch));
  return (
    <CopyWizard
      title={t("det.act.copyTitle", { name: unit.name })}
      at={at}
      onAt={setAt}
      chosen={groupsOf(unit.properties)
        .filter((id) => groups.has(id))
        .map((id) => t(`det.act.group.${id}`))}
      count={n}
      tooMany={n > limits.selectMax}
      busy={planning.progress !== null}
      status={planning.progress ? t("det.act.progress", { ...planning.progress }) : undefined}
      onPlan={plan}
      onUnplan={planning.back}
      onClose={onClose}
      what={
        <section className="cp-col">
          <div className="cp-scroll">
            {groupsOf(unit.properties).map((id) => (
              <label key={id} className="cp-group">
                <input type="checkbox" checked={groups.has(id)} onChange={(e) => toggle(id, e.target.checked)} />
                <span>{t(`det.act.group.${id}`)}</span>
              </label>
            ))}
          </div>
          <p className="sub cp-src">
            {t("det.act.source", { place: [camera?.name, server].filter(Boolean).join(" · ") })}
            {!builtin && ` ${t("det.act.noBuiltin")}`}
          </p>
        </section>
      }
      whom={
        <section className="cp-col cp-col-list">
          <Picker recipients={recipients} value={picked} onChange={setPicked} />
          <p className="sub cp-hint">
            {t(builtin ? "det.act.toBuiltin" : "det.act.to")} {t("copy.shift")}
          </p>
        </section>
      }
      plan={
        planning.plan && (
          <PlanWindow
            action="copy"
            plan={planning.plan}
            onBack={() => {
              planning.back();
              setAt("whom");
            }}
            onClose={onClose}
          />
        )
      }
    />
  );
}
