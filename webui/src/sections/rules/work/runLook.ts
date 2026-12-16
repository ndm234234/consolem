import type { IconName } from "../../../ui/Icon";
import type { Outcome } from "./flow";
import type { RunState } from "./runs";

export const RUN_ICON: Readonly<Record<RunState, IconName>> = {
  wait: "circle-pause",
  now: "clock",
  ok: "check",
  failed: "x",
  cancelled: "x",
};
/** Задание: исход, а пока его нет — состояние */
export const TASK_ICON: Readonly<Record<Outcome | "now" | "skipped" | "cancelled", IconName>> = {
  now: "clock",
  skipped: "minus",
  ok: "check",
  rejected: "rotate-ccw",
  stagnation: "minus",
  failed: "x",
  cancelled: "x",
};
