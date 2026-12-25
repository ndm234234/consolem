import type { Unit } from "../../core/api/gen/contract.schemas";
import { useStopText } from "../../form/plugin/StopNote";
import { Icon } from "../../ui/Icon";

/** Плагин выключают: что остановится после «Применить». */
export function PlanNote({ unit }: { unit: Unit }) {
  const text = useStopText(unit);
  return (
    text !== null && (
      <div className="nt bk-warn">
        <Icon name="triangle-alert" /> {text}
      </div>
    )
  );
}
