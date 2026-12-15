import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { SwitchRow } from "../../../form/detectors/rows";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { Picker, type Picked } from "./Picker";
import { PlanWindow } from "./PlanWindow";
import { RowsTable } from "./RowsTable";
import { useActionPlan, type Mode } from "./usePlan";
import { usePlanning } from "./usePlanning";
import { useRecipients } from "./useRecipients";

const MODES = ["all", "visual", "config"] as const satisfies readonly Mode[];

/** «Сбросить к умолчаниям…»: что вернётся у этого детектора и у таких же. */
export function ResetWindow({ unit, onClose }: { unit: Unit; onClose: () => void }) {
  const t = useT();
  const { limits } = useSystem();
  const problemText = useProblemText();
  const { readDefaults, resetRows, resetPlan } = useActionPlan();
  const planning = usePlanning();
  const [mode, setMode] = useState<Mode>("all");
  const [also, setAlso] = useState(false);
  const [picked, setPicked] = useState<Picked>(new Map());
  const recipients = useRecipients(unit, also);
  // Ответ режима живёт, пока открыто это окно: следующее спросит снова
  const opening = useId();
  const { data, error, isFetching } = useQuery({
    queryKey: ["detector-defaults", unit.uid, opening, mode],
    staleTime: Infinity,
    queryFn: () => readDefaults(unit.uid, mode),
  });
  if (planning.plan) return <PlanWindow action="reset" plan={planning.plan} onBack={planning.back} onClose={onClose} />;

  const rows = data ? resetRows(data) : [];
  const others = also ? [...picked.values()] : [];
  const ready = (rows.length > 0 || others.length > 0) && others.length <= limits.selectMax;
  const plan = () => void planning.start(others.length + 1, (watch) => resetPlan([unit, ...others], mode, watch));
  return (
    <Dialog
      wide
      title={t("det.act.resetTitle", { name: unit.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.undo")}</Button>
          <Button primary disabled={!ready || isFetching || planning.progress !== null} onClick={plan}>
            {t("det.act.showPlan")}
          </Button>
        </>
      }
    >
      {planning.progress && (
        <p className="sub" role="status">
          {t("det.act.progress", { ...planning.progress })}
        </p>
      )}
      <div inert={planning.progress !== null}>
        <p>{t("det.act.resetIntro")}</p>
        <div className="dw-seg dac-mode" role="group" aria-label={t("det.act.modes")}>
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              className={m === mode ? "on" : ""}
              disabled={isFetching}
              onClick={() => setMode(m)}
            >
              {t(`det.act.mode.${m}`)}
            </button>
          ))}
        </div>
        {error ? (
          <div className="nt err" role="alert">
            {problemText(error)}
          </div>
        ) : !data ? (
          <p className="sub" role="status">
            {t("common.loading")}
          </p>
        ) : rows.length > 0 ? (
          <RowsTable rows={rows} now />
        ) : (
          <div className="nt">
            <Icon name="check" /> {t("det.act.already")}
          </div>
        )}
        <p className="sub dac-keep">{t("det.act.keeps")}</p>
        <div className="dac-also-sw">
          <SwitchRow
            label={t("det.act.also")}
            on={also}
            help={t("det.act.alsoHelp")}
            disabled={false}
            onChange={setAlso}
          />
          {also && <Picker recipients={recipients} value={picked} onChange={setPicked} />}
        </div>
      </div>
    </Dialog>
  );
}
