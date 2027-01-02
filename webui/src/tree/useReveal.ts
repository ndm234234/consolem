import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useStore } from "zustand";
import { getTreePaths } from "../core/api/gen/contract";
import type { TreeNode, TreePathStep } from "../core/api/gen/contract.schemas";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { groupsOf, layoutOf, type SliceId, type System } from "../core/kinds/system";
import { nav, useNav } from "../core/nav/nav";
import { groupPlace } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { isStored } from "../core/units/stored";
import { refKey } from "./branchReader";
import { readFolderPlan } from "./folderMoves";
import { standsIn } from "./laid";
import { groupId, treeShape } from "./shape";
import { setOpen, treeState } from "./treeState";
import { useTreeView } from "./useTree";

const NO_NAMES = { nofolder: "", unalloc: "", svcs: "", norec: "", asnet: "", asbare: "", unlinked: "" };

/** «Показать в дереве»: раскрыть путь к объекту. Нет его в этом разделе — открыть первый на рельсе, где он есть. Нет в этом срезе — открыть срез, где он есть: по ссылке (stay) к хранилищу среза не меняют, а сразу после выбора среза («slice») не меняют ни среза, ни папок. Ответ show — false, если строки объекта дерево не покажет; true — покажет или человек уже ушёл с объекта. */
export function useReveal({ section, slice, group }: ReturnType<typeof useTreeView>) {
  const client = useQueryClient();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const pinned = useStore(treeState, (s) => s.pinned);
  const wish = useStore(treeState, (s) => s.wish);

  const find = useCallback(
    async (node: string, stay: boolean | "slice" = false): Promise<boolean> => {
      // Пока сервер отвечал, человек ушёл с этого объекта или выбрал другой срез: его переход не отменять
      const left = () => {
        const now = nav.getState().place;
        return (
          now.node !== place.node || now.app !== place.app || now.slice !== place.slice || now.group !== place.group
        );
      };
      // Видеокарта стоит под своим сервером
      const own = groupPlace(node);
      const server = own?.group === "gpu" ? own.ownerId : null;
      const id = server ?? node;
      // Внешний распознаватель и мультикамерный трекер: строки у них только в «Детекторах» по видам, как в старой
      if (server === null && (await isServerDetector(client, system, id))) {
        const there = slice === "det" && group === "kind";
        if (left()) return true;
        if (there) return true;
        if (stay === "slice" || !system.slices.includes("det")) return false;
        go({ ...nav.getState().place, slice: "det", group: "kind" });
        return true;
      }
      // «Детекторы»: открытая папка отбирает список, строки у неё там нет. Среза человека не меняем
      const many = system.trees.length > 1;
      if (
        stay &&
        slice === "det" &&
        (!many || place.slice === slice) &&
        (own || (await isOne(client, system, id, "core.folder/1")))
      )
        return false;
      // Строка тома — только в раскладках системы
      const volume = await isOne(client, system, id, "vms.volume/1");
      const reads = new Map<string, ReturnType<typeof readPath>>();
      const pathIn = (layout: string) => {
        const read = reads.get(layout) ?? readPath(client, layout, id);
        reads.set(layout, read);
        return read;
      };
      const views = viewsFrom(system, { section, slice, group });
      // Разделов много: пути спрашиваем сразу все, а не по одному
      if (many && stay !== "slice") for (const at of views) void pathIn(layoutOf(at.slice, at.group));
      for (const at of views) {
        if (server !== null && at.group !== "server") continue;
        if (volume && !at.slice.startsWith("lay:")) continue;
        if (stay === "slice" && (at.slice !== slice || at.group !== group)) return false;
        // Том ведут в раскладку системы, поэтому здесь — только хранилище
        if (
          stay &&
          at.slice !== slice &&
          at.section === section &&
          STORAGE_SLICES.has(slice) &&
          (await isOne(client, system, id, "vms.archive/1"))
        ) {
          // Хранилищ в этом разделе нет вовсе — искать в следующих
          if (many && !section?.layouts.some((l) => l.id === "servers" || l.id === "archives")) continue;
          return false;
        }
        const layout = layoutOf(at.slice, at.group);
        const path = await pathIn(layout);
        const shape = treeShape(system, at.slice, at.group, NO_NAMES);
        const plan = await readFolderPlan(client).catch(() => null);
        // Объект лежит в нескольких папках: раскрыты все
        const chains = (path?.items[0]?.chains ?? [])
          .map((c) => plan?.rechain(c) ?? c)
          .map((c) => asService(system, c, at.slice, layout))
          .filter(
            (chain) =>
              chain.length > 0 &&
              (!many || standsIn(system, layout, chain.at(-1)?.kind ?? "")) &&
              isLaidOut(system, chain, layout) &&
              chain.every((step, i) => {
                const parent = chain[i - 1];
                return shape.shows(stepNode(step, true), parent ? stepNode(parent, true) : null);
              }),
          );
        if (left()) return true;
        if (!chains.length) continue;
        // Камеры с хранилищем нет в «Без записи»: её строка — прямо под доменом
        const unit = await client.query(unitQuery(id)).catch(() => null);
        if (left()) return true;
        const stored = system.feature("unitsNoArchive") && unit !== null && isStored(unit) ? id : null;
        const { open, pins } = waysTo(system, chains, layout, stored);
        setOpen(`${at.slice}|${at.group}`, [...open, ...(server !== null ? [server] : [])], true);
        const to = { ...nav.getState().place, slice: at.slice, group: at.group };
        // Место не назвало среза: назвать его тем же шагом, иначе «Назад» вернёт в раздел, где объекта нет
        if (many && (place.slice === undefined || (stay && at.section !== section))) nav.getState().settle(to);
        else if (at.slice !== slice || at.group !== group) go(to);
        treeState.setState((s) => ({ pinned: pins, wish: s.wish + 1 }));
        return true;
      }
      return false;
    },
    [client, system, section, slice, group, go, place],
  );
  const show = useCallback(
    async (node: string, stay: boolean | "slice" = false) => {
      if (system.trees.length < 2 || place.slice !== undefined) return find(node, stay);
      const { steps, pos } = nav.getState();
      const from = steps[pos - 1]?.place;
      const seekingFrom = from?.tree ?? from?.app ?? "";
      treeState.setState({ seekingFrom });
      try {
        return await find(node, stay);
      } finally {
        treeState.setState({ seekingFrom: null });
      }
    },
    [system, place, find],
  );

  return { pinned, wish, show };
}

const readPath = (client: QueryClient, layout: string, id: string) =>
  client
    .query({ queryKey: ["path", layout, id], queryFn: () => getTreePaths({ layout, ids: id }), staleTime: 0 })
    .catch(() => null);

// Срезы, где к хранилищу приходят без смены среза
const STORAGE_SLICES = new Set<SliceId>(["all", "cam", "srv", "arch"]);
async function isOne(client: QueryClient, system: System, id: string, profile: string): Promise<boolean> {
  const unit = await client.query(unitQuery(id)).catch(() => null);
  return unit !== null && isOf(system, unit.kind, profile);
}

async function isServerDetector(client: QueryClient, system: System, id: string): Promise<boolean> {
  const unit = await client.query(unitQuery(id)).catch(() => null);
  return system.kinds.get(unit?.kind ?? "")?.["x-ui-category"]?.some((c) => c.group === "detsrv") === true;
}

/** Раскрыть пути ко всем объектам, которые этот срез показывает. */
export function useShowAll() {
  const system = useSystem();
  const { slice, group, view } = useTreeView();
  return async (ids: readonly string[]) => {
    const layout = layoutOf(slice, group);
    const { items } = await getTreePaths({ layout, ids: ids.slice(0, system.limits.idsMax).join(",") }).catch(() => ({
      items: [],
    }));
    const chains = items.flatMap((i) => i.chains).filter((c) => c.length > 0 && isLaidOut(system, c, layout));
    const { open, pins } = waysTo(system, chains, layout);
    setOpen(view, open, true);
    treeState.setState((s) => ({ pinned: new Map([...s.pinned, ...pins]), wish: s.wish + 1 }));
  };
}

type View = Pick<ReturnType<typeof useTreeView>, "section" | "slice" | "group">;
/** Где искать строку объекта: открытое место, затем его раздел, затем остальные разделы по порядку рельса. */
function viewsFrom({ trees, kinds }: System, { section, slice, group }: View): View[] {
  const viewsOf = (tree: System["trees"][number]) =>
    tree.slices.flatMap((s) => groupsOf(s, tree.layouts, kinds).map((g) => ({ section: tree, slice: s, group: g })));
  const all = section ? viewsOf(section) : [];
  const rest = all.filter((v) => v.slice !== slice || v.group !== group);
  // Из «Хранилищ» — к серверам: там объект на том же месте. Иначе сначала другие группировки этого среза
  const isFar = (v: (typeof all)[number]) => (slice === "arch" ? v.group === "folder" : v.slice !== slice);
  const near = rest.toSorted((a, b) => Number(isFar(a)) - Number(isFar(b)));
  return [{ section, slice, group }, ...near, ...trees.filter((tree) => tree !== section).flatMap(viewsOf)];
}

/** Путь сервер даёт и там, где раскладка объект не показывает: хранилище и сервер — не в папках. */
function isLaidOut(system: System, chain: readonly Pick<TreePathStep, "kind">[], layout: string): boolean {
  const top = chain.find(({ kind }) => !isOf(system, kind, "core.domain/1") && !isOf(system, kind, "core.folder/1"));
  if (!top) return true;
  // «Хранилища»: камеры консоль там к пути не ведёт
  if (layout === "archives")
    return chain
      .slice(chain.indexOf(top))
      .every((s) => ["vms.server/1", "vms.archive/1", "vms.volume/1"].some((p) => isOf(system, s.kind, p)));
  if (layout === "folders") return !["vms.server/1", "vms.archive/1"].some((p) => isOf(system, top.kind, p));
  return true;
}

/** Что раскрыть на пути и какие строки поставить, если их страница ещё не прочитана. */
function waysTo(
  system: System,
  chains: readonly TreePathStep[][],
  layout: string,
  /** Камера, у которой есть хранилище */
  stored: string | null = null,
) {
  const pins = new Map<string, TreeNode[]>();
  const open: string[] = [];
  const add = (chain: TreePathStep[]) => (step: TreePathStep, i: number) => {
    const parent = chain[i - 1];
    const inner = i < chain.length - 1;
    const node = stepNode(step, inner);
    if (inner) open.push(step.id);
    // Сразу под областью объект бывает в группе, которую делает консоль
    const group = i === 1 ? ownGroupOf(system, step, layout) : null;
    const own = group === "norec" && step.id === stored ? null : group;
    const place = own && parent ? groupId(own, parent.id) : (parent?.id ?? null);
    if (own && place) open.push(place);
    // Сетевое хранилище: страница — домена, а строка — в группе
    if (parent && i === 1 && layout === "archives" && isOf(system, step.kind, "vms.archive/1"))
      open.push(groupId("asnet", parent.id));
    const key = refKey({ layout, id: place });
    const pinned = pins.get(key) ?? [];
    if (!pinned.some((n) => n.id === node.id)) pins.set(key, [...pinned, node]);
  };
  for (const chain of chains) chain.forEach(add(chain));
  return { open, pins };
}

/** Служба на сервере (пульт, шлюз, динамик сервера): в «Папках» среза «Оборудование» она в группе «Службы» домена. */
function asService(system: System, chain: TreePathStep[], slice: SliceId, layout: string): TreePathStep[] {
  const [domain, server, unit] = chain;
  if (slice !== "all" || layout !== "folders" || chain.length !== 3 || !domain || !server || !unit) return chain;
  return isOf(system, server.kind, "vms.server/1") && isServerService(system, unit.kind) ? [domain, unit] : chain;
}
const isServerService = ({ kinds }: System, kind: string) => {
  const k = kinds.get(kind);
  return (
    k?.parents.includes("server") === true &&
    !["recognizer.ext", "tracker.global"].includes(kind) &&
    !["vms.archive/1", "vms.server/1", "vms.volume/1", "vms.script/1"].some((p) => k.implements?.includes(p))
  );
};

/** Группа консоли, в которой стоит объект прямо под доменом. */
export function ownGroupOf(system: System, step: TreePathStep, layout: string) {
  const kind = system.kinds.get(step.kind);
  const has = (profile: string) => kind?.implements?.includes(profile) === true;
  if (layout === "folders" && !has("core.folder/1"))
    return kind?.["x-ui-category"]?.some((c) => c.view === "sys") || isServerService(system, step.kind)
      ? "svcs"
      : "nofolder";
  if (layout === "servers" && !has("vms.server/1") && !has("vms.archive/1")) return "norec";
  return null;
}

function stepNode({ id, kind, name }: TreePathStep, hasChildren: boolean): TreeNode {
  return { id, kind, name, parentId: null, hasChildren };
}
