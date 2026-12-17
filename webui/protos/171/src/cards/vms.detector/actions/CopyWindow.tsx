import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { StepTitle } from "../../../form/StepTitle";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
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
  const recipients = useRecipients(unit, true);
  if (planning.plan) return <PlanWindow action="copy" plan={planning.plan} onBack={planning.back} onClose={onClose} />;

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
    <Dialog
      wide
      title={t("det.act.copyTitle", { name: unit.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.undo")}</Button>
          <Button
            primary
            disabled={!n || n > limits.selectMax || !groups.size || planning.progress !== null}
            onClick={plan}
          >
            {n ? t("card.showPlan", { n }) : t("det.act.showPlan")}
          </Button>
        </>
      }
    >
      {planning.progress && (
        <p className="sub" role="status">
          {t("det.act.progress", { ...planning.progress })}
        </p>
      )}
      <div className="cp-wrap cp-2" inert={planning.progress !== null}>
        <section className="cp-col">
          <StepTitle n={1}>{t("copy.what")}</StepTitle>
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
        <section className="cp-col cp-col-list">
          <StepTitle n={2}>{t("copy.whom")}</StepTitle>
          <Picker recipients={recipients} value={picked} onChange={setPicked} />
          <p className="sub">{t(builtin ? "det.act.toBuiltin" : "det.act.to")}</p>
        </section>
      </div>
    </Dialog>
  );
}
