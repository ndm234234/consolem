import type { PlanValueProps } from "../core/kinds/card";
import { useSystem } from "../core/kinds/SystemProvider";
import { useAlarmKinds } from "./serverLabels";

/** «Тревожные виды» в плане: названия событий, как на карточке. */
export function AlarmKindsValue({ value }: PlanValueProps) {
  const kinds = useAlarmKinds(useSystem());
  const codes = Array.isArray(value) ? value.map(String) : [];
  return codes.map((code) => kinds.find((k) => k.id === code)?.label ?? code).join(", ") || "—";
}
