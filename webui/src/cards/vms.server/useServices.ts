import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { isOf } from "../../core/kinds/abilities";
import { isPlugin } from "../../core/kinds/plugin";
import { useSystem } from "../../core/kinds/SystemProvider";
import { kindsOfView, NO_KINDS, unitsQuery } from "../../core/units/lists";

// Их показывает срез «Детекторы»
const DETECTORS = ["recognizer.ext", "tracker.global"];

/** Службы сервера: те, что на нём работают, и те, что лежат под ним. Скрипты — в «Автоматизации», плагины — на своей вкладке. undefined — ещё не прочитаны. */
export function useServices({ uid }: Unit): Unit[] | undefined {
  const system = useSystem();
  const kind = kindsOfView(system, "sys");
  const working = useQuery(unitsQuery({ serverId: uid, kind })).data;
  const under = [...system.kinds.values()]
    .filter((k) => k.parents.includes("server") && !k.implements?.includes("vms.script/1") && !isPlugin(system, k.kind))
    .map((k) => k.kind);
  const own = useQuery(unitsQuery({ parentId: uid, kind: under.join(",") || NO_KINDS })).data;
  if (!working || !own) return undefined;
  const byName = (list: Unit[]) => list.sort((a, b) => (a.name < b.name ? -1 : 1));
  // Динамик камеры того же вида, что динамик сервера, — не служба
  const all = [...byName(working.filter((u) => u.parentId === null)), ...byName([...own])].filter(
    (u) =>
      !DETECTORS.includes(u.kind) && !isOf(system, u.kind, "vms.archive/1") && !isOf(system, u.kind, "vms.server/1"),
  );
  return [...new Map(all.map((u) => [u.uid, u])).values()];
}
