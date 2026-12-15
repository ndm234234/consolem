import { createStore } from "zustand/vanilla";
import type { UnitKind } from "../../../core/api/gen/contract.schemas";
import { drafts, pageSteps } from "../../../core/draft/drafts";
import type { MessageKey } from "../../../core/i18n/languages";
import type { CardMenuItem } from "../../../core/kinds/card";
import type { System } from "../../../core/kinds/system";
import { isRunning, queue } from "../../../core/ops/queue";

type Action = "reset" | "copy";
/** Что выбрали в меню: карточка детектора откроет окно. */
export const asked = createStore<{ uid: string | null; action?: Action }>(() => ({ uid: null }));
export const clearAsked = () => asked.setState({ uid: null }, true);

/** Почему пункт недоступен, как в старой (dacWhy); null — доступен. */
export function whyNot(action: Action, uid: string, kind: UnitKind, system: Pick<System, "can">): MessageKey | null {
  if (action === "reset" && !system.can("runUnitAction")) return "det.act.no.run";
  if (!system.can("createOperation")) return "det.act.no.edit";
  if (action === "reset" && !kind.actions?.some((a) => a.id === "defaults")) return "det.act.no.defaults";
  const { drafts: all, steps } = drafts.getState();
  // Правки поддетекторов — в том же окне
  const edited = Object.values(all).some((d) => (d.base.uid === uid || d.base.parentId === uid) && d.edits.length > 0);
  if (edited || pageSteps(steps, uid).length > 0) return "det.act.no.draft";
  return isRunning(queue.getState().job) ? "queue.wait" : null;
}

const ITEMS = [
  { id: "detReset", label: "det.act.reset", icon: "rotate-ccw", action: "reset" },
  { id: "detCopy", label: "det.act.copy", icon: "copy", action: "copy" },
] as const;
/** Пункты меню детектора: «Сбросить к умолчаниям…» и «Применить к другим…». */
export const actionItems = (kind: UnitKind, system: System): CardMenuItem[] =>
  ITEMS.map(({ action, ...item }) => ({
    ...item,
    why: (unit) => whyNot(action, unit.uid, kind, system),
    run: (uid) => asked.setState({ uid, action }, true),
  }));
