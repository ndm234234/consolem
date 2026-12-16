import { useDomainChoice } from "../../core/domain/domain";
import { useAccess } from "./AccessProvider";
import type { AccessRole } from "./model";
import { baseRights, hiddenFolders, wizardFolders } from "./roleBase";
import { useAccessReference } from "./useWords";

/** Права новой роли по основе: «role:id», «tpl:id» или "" — пусто. */
export function useBaseRights() {
  const reference = useAccessReference();
  const { state, world } = useAccess();
  return (base: string) => baseRights(state, reference, world.rules, base);
}
/** Сколько прав новая роль несёт сверх того, что показывает мастер. */
export function useHidden(role: AccessRole) {
  const domain = useDomainChoice();
  const { world } = useAccess();
  const shown = new Set(wizardFolders(world.folders, domain).map((f) => f.id));
  return { folders: hiddenFolders(role, shown), objects: Object.keys(role.objectAccess).length };
}
