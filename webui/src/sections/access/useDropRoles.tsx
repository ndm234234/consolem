import { useState, type ReactNode } from "react";
import { useAccess } from "./AccessProvider";
import { bareAfter, takeRoles } from "./dropRoles";
import { LastRole } from "./LastRole";

export interface Drop {
  ids: readonly string[];
  roleIds: readonly string[];
  /** Роли сняли, пользователи остались */
  onDone?: () => void;
}
/** Снять роли. Остаётся пользователь без единой роли — сначала окно: сменить роль, удалить или оставить так. */
export function useDropRoles(): { drop: (what: Drop) => void; window: ReactNode } {
  const { state, change } = useAccess();
  const [asked, setAsked] = useState<Drop | null>(null);
  const drop = (what: Drop) => {
    if (bareAfter(state, what.ids, what.roleIds).length) setAsked(what);
    else if (change(takeRoles(what.ids, what.roleIds))) what.onDone?.();
  };
  return { drop, window: asked && <LastRole what={asked} onClose={() => setAsked(null)} /> };
}
