import { useQuery } from "@tanstack/react-query";
import { getTreePaths } from "../core/api/gen/contract";
import { useStore } from "zustand";
import type { Unit } from "../core/api/gen/contract.schemas";
import { shown } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { layoutOf, type System } from "../core/kinds/system";
import { gpuId } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { isStored } from "../core/units/stored";
import { useFolderPlan } from "../tree/folderMoves";
import { SERVICES } from "../tree/handKinds";
import { treeState } from "../tree/treeState";
import { useTreeView } from "../tree/useTree";

/** Шаг пути: node и tab — что откроет щелчок. */
export interface Crumb {
  id: string;
  name: string;
  tab?: string;
}
interface Step {
  id: string;
  kind: string;
  name: string;
}

/** Путь в раскладке. Цепочек несколько — та, по которой объект открыли в дереве, иначе самая короткая.
 *  inside — папки объекта с черновиком, как в старой: из папки, откуда его убрали, путь не идёт;
 *  через добавленную папку идёт; папок не осталось — путь через «Без папки» (домен и сам объект). */
function useChain(uid: string, layout: string, on: boolean, inside?: readonly string[]): Step[] {
  const system = useSystem();
  const { layouts, can } = system;
  const known = layouts.some((l) => l.id === layout);
  const picked = useStore(treeState, (s) => s.picked);
  const enabled = on && known && can("getTreePaths");
  const plan = useFolderPlan();
  const served =
    useQuery({
      queryKey: ["path", layout, uid],
      enabled,
      staleTime: 60_000,
      queryFn: () => getTreePaths({ layout, ids: uid }),
    }).data?.items[0]?.chains ?? [];
  // Папка на пути ждёт переноса в плане: путь — как в дереве
  const read = plan ? served.map(plan.rechain) : served;
  const self = read[0]?.at(-1);
  const added = inside?.filter((f) => !read.some((c) => c.at(-2)?.id === f)) ?? [];
  const extra =
    useQuery({
      queryKey: ["path", layout, added.join(",")],
      enabled: enabled && added.length > 0,
      staleTime: 60_000,
      queryFn: () => getTreePaths({ layout, ids: added.join(",") }),
    }).data?.items.flatMap((i) => i.chains) ?? [];
  const through = self
    ? (plan ? extra.map(plan.rechain) : extra)
        .filter((c) => added.includes(c.at(-1)?.id ?? ""))
        .map((c) => [...c, self])
    : [];
  const kept = inside ? [...read.filter((c) => !outOf(system, c, inside)), ...through] : read;
  const domain = read[0]?.[0];
  const chains = kept.length || !inside || !domain || !self || domain === self ? kept : [[domain, self]];
  const own = picked === null ? undefined : chains.find((c) => picked.endsWith(c.map((s) => s.id).join("/")));
  return own ?? chains.reduce<Step[] | null>((a, b) => (a && a.length <= b.length ? a : b), null) ?? [];
}

/** Цепочка идёт через папку, которой у объекта уже нет: она стоит прямо перед ним. */
function outOf(system: System, chain: readonly Step[], inside: readonly string[]): boolean {
  const holder = chain.at(-2);
  return !!holder && isOf(system, holder.kind, "core.folder/1") && !inside.includes(holder.id);
}

const uidOf = (value: unknown) => (typeof value === "string" ? value : "");

/** Путь к объекту до него самого: где он лежит, а у камеры — ещё и куда пишет. */
export function useCrumbs(unit: Unit): Crumb[] {
  const t = useT();
  const system = useSystem();
  const is = (profile: string) => isOf(system, unit.kind, profile);
  const camera = is("vms.camera/1");
  const detector = is("vms.detector/1");
  const service = SERVICES.has(unit.kind);
  const archiveId = camera ? uidOf(unit.properties["archiveId"]) : "";
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const inside = draft ? (shown(unit, draft, ["folders"]) as string[] | undefined) : undefined;
  const { section, slice, group } = useTreeView();
  const first = system.layouts[0]?.id ?? "";
  // В разделе нет общей раскладки — путь как в его дереве
  const byFirst = system.trees.length < 2 || section?.layouts.some((l) => l.id === first) === true;
  const layout = byFirst ? first : layoutOf(slice, group);
  const folders = useChain(unit.uid, layout, true, byFirst ? inside : undefined);
  const servers = useChain(unit.uid, "servers", camera || detector || service);
  const archive = useQuery({ ...unitQuery(archiveId), enabled: archiveId !== "" }).data;
  const server = servers.find((s) => isOf(system, s.kind, "vms.server/1"));
  const gpu = useGpu(detector ? server?.id : undefined);

  const domain = folders[0];
  if (!domain || domain.id === unit.uid) return [];
  const norec = { id: domain.id, name: t("tree.group.norec"), tab: "cams" };
  if ((detector || service) && server)
    return [domain, server, ...(gpu ? [gpu] : []), ...(detector ? servers.slice(-2, -1).map(toDetectors) : [])];
  const inner = [...(byFirst ? noFolder(system, folders, t("tree.group.nofolder")) : []), ...folders.slice(1, -1)];
  if (!camera) return [domain, ...inner];
  const home = [...(server ? [server] : []), ...(archive ? [{ id: archive.uid, name: archive.name }] : [])];
  const record = isStored(unit) ? home : [norec];
  return [domain, ...record, ...inner];
}

/** Камера детектора: открывается на своих детекторах. */
const toDetectors = ({ id, name }: Step): Crumb => ({ id, name, tab: "det" });

/** «Без папки»: объект верхнего уровня, который лежит не в папке и не на сервере. */
function noFolder(system: System, [domain, top]: Step[], name: string): Crumb[] {
  const placed =
    !top || ["core.folder/1", "vms.server/1", "vms.archive/1"].some((profile) => isOf(system, top.kind, profile));
  return !domain || placed ? [] : [{ id: `nofolder:${domain.id}`, name }];
}

function useGpu(serverId: string | undefined): Crumb | null {
  const server = useQuery({ ...unitQuery(serverId ?? ""), enabled: serverId !== undefined }).data;
  const gpu = server?.status?.observed?.["gpu"] as { model?: string } | null | undefined;
  return server && gpu?.model ? { id: gpuId(server.uid), name: gpu.model } : null;
}
