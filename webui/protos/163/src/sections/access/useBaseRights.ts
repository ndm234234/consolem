import { useDomainChoice } from "../../core/domain/domain";
import { useAccess } from "./AccessProvider";
import { baseRights, wizardFolders } from "./roleBase";
import { useAccessReference } from "./useWords";

/** Права новой роли по основе: «role:id», «tpl:id» или "" — пусто. */
export function useBaseRights() {
  const domain = useDomainChoice();
  const reference = useAccessReference();
  const { state, world } = useAccess();
  const shown = new Set(wizardFolders(world.folders, domain).map((f) => f.id));
  return (base: string) => baseRights(state, reference, base, shown);
}
