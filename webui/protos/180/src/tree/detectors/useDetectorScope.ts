import { useQuery } from "@tanstack/react-query";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { groupPlace } from "../../core/units/group";
import { unitQuery } from "../../core/units/queries";
import { useFolders } from "../../core/units/useFolders";
import { useTreeView } from "../useTree";
import type { Scope } from "./rows";

/** Срез «Детекторы» открыт на домене, папке или сервере: чьи детекторы показать. Папку отбирает фильтр списка. null — страница самого объекта. */
export function useDetectorScope(open: string | undefined): Scope | null {
  const system = useSystem();
  const on = useTreeView().slice === "det";
  const group = open === undefined ? null : groupPlace(open);
  const folders = useFolders(on);
  const unit = useQuery({ ...unitQuery(open ?? ""), enabled: on && open !== undefined && !group }).data;
  if (!on || open === undefined) return null;
  if (group) return group.group === "nofolder" ? { of: "all" } : null;
  // Папку выбрали в фильтре: она уже прочитана, и список не уходит с экрана
  if (folders.get(open)) return { of: "all" };
  if (!unit) return null;
  if (["core.domain/1", "core.folder/1"].some((p) => isOf(system, unit.kind, p))) return { of: "all" };
  return isOf(system, unit.kind, "vms.server/1") ? { of: "server", uid: unit.uid } : null;
}
