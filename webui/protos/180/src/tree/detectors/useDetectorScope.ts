import { useQuery } from "@tanstack/react-query";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { groupPlace } from "../../core/units/group";
import { usePlacePages, useVariant } from "../../core/variant";
import { unitQuery } from "../../core/units/queries";
import { useTreeView } from "../useTree";
import type { Scope } from "./rows";

/** Срез «Детекторы» открыт на домене, папке или сервере: чьи детекторы показать. null — страница самого объекта. */
export function useDetectorScope(open: string | undefined): Scope | null {
  const system = useSystem();
  const tree = useTreeView();
  const pages = usePlacePages();
  const flat = useVariant() === "flat";
  const on = tree.slice === "det";
  const group = open === undefined ? null : groupPlace(open);
  const unit = useQuery({ ...unitQuery(open ?? ""), enabled: on && open !== undefined && !group }).data;
  if (!on || (pages && tree.group === "folder")) return null;
  if (group?.group === "nofolder" && flat) return { of: "all" };
  if (group) return group.group === "nofolder" ? { of: "nofolder", domainId: group.ownerId } : null;
  if (!unit) return null;
  const { kind } = unit;
  // Дерево по видам: детекторы всех доменов
  if (tree.group !== "folder" && ["core.domain/1", "core.folder/1"].some((p) => isOf(system, kind, p)))
    return { of: "all" };
  if (isOf(system, unit.kind, "core.domain/1")) return { of: "domain", domainId: unit.uid };
  if (isOf(system, unit.kind, "core.folder/1")) return { of: "folder", uid: unit.uid };
  if (isOf(system, unit.kind, "vms.server/1")) return { of: "server", uid: unit.uid };
  return null;
}
