import { compareText } from "../core/i18n/compare";
import type { ListUnitsParams, TreeNode, Unit } from "../core/api/gen/contract.schemas";
import { layoutOf, type Grouping, type SliceId, type System } from "../core/kinds/system";
import { gpuId, unallocId } from "../core/units/group";
import { NO_KINDS } from "../core/units/lists";
import type { Section, TreeShape } from "./rows";
import type { Fill } from "./useSliceFill";

export type KindsOf = System["kinds"];

/** Группа, которой на сервере нет. */
type OwnGroup = "nofolder" | "unalloc" | "svcs" | "norec" | "asnet" | "asbare";
export type GroupNames = Record<OwnGroup | "unlinked", string>;
export const groupId = (group: string, domainId: string) => `${group}:${domainId}`;
export const UNLINKED = "unlinked:";
// Объекты сервера, которые показывает срез «Детекторы», а не группа «Службы»
const SERVER_DETECTORS = new Set(["recognizer.ext", "tracker.global"]);

// Что срез показывает: x-ui-category.view видов; срез без строки показывает всё
const VIEWS = new Map<SliceId, readonly string[]>([
  ["all", ["cam", "sys"]],
  ["cam", ["cam"]],
  ["acfa", ["acfa"]],
  ["srv", ["sys"]],
]);

/** Прочитанное заранее: порядок серверов, хранилища, домены, где в срезе есть объекты. */
export interface TreeFacts {
  servers?: readonly string[] | undefined;
  archives?: readonly Pick<Unit, "uid" | "parentId" | "domainId">[] | undefined;
  domains?: readonly { uid: string; name: string }[] | undefined;
  fill?: Fill | null;
  /** fill ещё читается */
  filling?: boolean;
  /** Видеокарта по uid сервера */
  gpus?: ReadonlyMap<string, string>;
  /** Камеры, чьи детекторы считает сервер; null — не прочитаны */
  gpuCameras?: ((server: string) => readonly string[]) | null;
}

/** Как срез раскладывает объекты: что внутри узла и что видно. */
export function treeShape(
  system: Pick<System, "kinds" | "feature">,
  slice: SliceId,
  grouping: Grouping,
  names: GroupNames,
  domain: string | null = null,
  { servers, archives, domains = [], fill = null, filling = false, gpus, gpuCameras = null }: TreeFacts = {},
): TreeShape {
  const { kinds } = system;
  // «Только по правилу» — камера с хранилищем: в группе камер без записи её нет. Система без отбора судит по записи
  const unbound: ListUnitsParams = system.feature("unitsNoArchive") ? { noArchive: true } : { noRecord: true };
  const layout = layoutOf(slice, grouping);
  const views = VIEWS.get(slice);
  const is = (node: TreeNode, profile: string) =>
    (node.implements ?? kinds.get(node.kind)?.implements ?? []).includes(profile);
  const isDomain = (node: TreeNode) => is(node, "core.domain/1");
  const isServer = (node: TreeNode) => is(node, "vms.server/1");
  const isArchive = (node: TreeNode) => is(node, "vms.archive/1");
  const isFolder = (node: TreeNode) => is(node, "core.folder/1");
  const isPlace = (node: TreeNode) => node.group === true || isDomain(node) || isFolder(node) || isServer(node);
  const kindsOfView = (view: string) =>
    [...kinds.values()].flatMap((k) =>
      k["x-ui-category"]?.some((c) => (c.view as string | undefined) === view) ? [k.kind] : [],
    );
  const detectors = slice === "det" && layout === "folders";
  const holders = archives && new Set(archives.map((a) => a.parentId));

  const inView = (node: TreeNode, view: string) =>
    kinds
      .get(node.kind)
      ?.["x-ui-category"]?.some((c) => c.view === view && (!c.subtype || c.subtype === node.unit?.subtype)) === true;

  function shows(node: TreeNode, parent: TreeNode | null): boolean {
    if (!parent && domain !== null && domain !== (isDomain(node) ? node.id : node.unit?.domainId)) return false;
    if (kinds.get(node.kind)?.shape === "document") return false;
    if (detectors && parent && !isPlace(node))
      return is(node, "vms.detector/1") || is(node, "vms.subdetector/1") || !fill || fill.inside.has(node.id);
    // Службы — в своей группе
    if (parent?.kind === "nofolder" && slice === "all" && inView(node, "sys")) return false;
    // «Серверы» — опись серверов: остальное в домене не показывают
    if (slice === "srv" && parent && isDomain(parent)) return isPlace(node) || isArchive(node);
    // Начинка устройства идёт за ним
    if (!views || isPlace(node) || (parent && !isPlace(parent))) return true;
    const category = kinds.get(node.kind)?.["x-ui-category"];
    // Хранилища и незнакомые виды: срез «ОПС/СКД» их не показывает
    if (!category?.length) return slice !== "acfa";
    // У шага пути нет данных объекта: подвид неизвестен
    const own = category.filter((c) => !c.subtype || !node.unit || c.subtype === node.unit.subtype);
    return own.some((c) => views.includes(c.view));
  }

  function ownGroup(id: OwnGroup, domain: TreeNode, units: ListUnitsParams, underServers?: string): Section {
    const node = groupNode(groupId(id, domain.id), id, names[id], domain.id);
    const ref = { layout, id: node.id, units: { domainId: domain.id, ...units } };
    return { group: node, ref: underServers ? { ...ref, underServers } : ref };
  }

  /** Срез «Хранилища»: сетевые — одной строкой сверху, серверы без хранилищ — одной строкой снизу. */
  function archiveSections(domain: TreeNode): Section[] {
    const ref = { layout, id: domain.id };
    const group = (id: "asnet" | "asbare") => groupNode(groupId(id, domain.id), id, names[id], domain.id);
    const bare = (n: TreeNode) => isServer(n) && holders?.has(n.id) === false;
    return [
      { ref, group: group("asnet"), only: isArchive, part: true },
      { ref, only: (n) => isServer(n) && !bare(n) },
      { ref, group: group("asbare"), only: bare, part: true },
    ];
  }

  /** Видеокарта сервера; в «Серверах» — без камер. */
  function gpuSection(server: TreeNode): Section[] {
    const model = gpus?.get(server.id);
    if (model === undefined) return [];
    const group = groupNode(gpuId(server.id), "gpu", model, server.id);
    const ids = gpuCameras?.(server.id).join(",");
    const units = ids ? { ids } : { kind: NO_KINDS };
    // Камеры в ключе: прочитались детекторы — ветка другая
    const ref = { layout: "servers", id: `${group.id}|${ids ?? ""}`, units };
    return [{ ref, group: { ...group, hasChildren: slice !== "srv" }, lone: true }];
  }

  const isUnknown = (node: TreeNode) => !kinds.get(node.kind)?.["x-ui-category"]?.length;
  const isCamera = (kind: string) => kinds.get(kind)?.implements?.includes("vms.camera/1") === true;
  // Регистратор: камеры — внутри него
  const recorders = new Set([...kinds.values()].filter((k) => isCamera(k.kind)).flatMap((k) => k.parents));
  const isRecorder = (node: TreeNode) => !isPlace(node) && recorders.has(node.kind);
  const hollow = (node: TreeNode) =>
    fill !== null &&
    (isPlace(node) || isRecorder(node)) &&
    node.kind !== "svcs" &&
    node.kind !== "norec" &&
    !fill.inside.has(node.id);
  const offline = (node: TreeNode) => node.unit?.status?.link === "offline";

  function canOpen(node: TreeNode): boolean {
    // Камеры и тома хранилища — в его карточке
    if (isArchive(node)) return false;
    if (slice === "arch")
      return isServer(node) ? holders?.has(node.id) !== false : isDomain(node) || node.group === true;
    if (isServer(node) && offline(node)) return false;
    if (isDomain(node) || node.kind === "unalloc" || !hollow(node)) return true;
    return isFolder(node) ? fill?.nested.has(node.id) === true : !isPlace(node);
  }

  return {
    root: { layout, id: null },
    tail:
      slice === "arch" && layout === "archives"
        ? {
            group: groupNode(UNLINKED, "unlinked", names.unlinked, null),
            sections: domains
              .filter((d) => domain === null || d.uid === domain)
              .map(({ uid, name }) => ({
                caption: name,
                ref: {
                  layout,
                  id: groupId("unlinked", uid),
                  units: { domainId: uid, ...unbound, implements: "vms.camera/1" },
                },
              })),
          }
        : null,
    shows,
    canOpen,
    hollow,
    holds: (node) => isPlace(node) || isRecorder(node),
    takes: (node, parent) => !isRecorder(parent) || isCamera(node.kind),
    noteOf: (node) => (isDomain(node) && offline(node) && slice !== "arch" && !detectors ? "domainOffline" : null),
    sort(nodes, parent) {
      if (!parent) return nodes.toSorted((a, b) => compareText(a.name, b.name, true));
      const list = isDomain(parent) ? servers : isServer(parent) ? archives?.map((a) => a.uid) : undefined;
      if (!list) return nodes;
      const order = new Map(list.map((uid, i) => [uid, i]));
      return nodes.toSorted((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || 0);
    },
    sectionsOf(node, from) {
      const main: Section = { ref: { layout: from, id: node.id } };
      if (isDomain(node) && from === "folders") {
        const free = ownGroup("nofolder", node, { noFolder: true });
        // Срез «Детекторы»: камеры без папки — прямо под доменом
        if (detectors) return [main, { ref: free.ref }];
        const services = kindsOfView("sys").filter((kind) => kinds.get(kind)?.parents.includes(null));
        // Службы на серверах (пульты, шлюзы, динамик сервера) — в той же группе, как в старой; распознаватели — у детекторов
        const onServers = [...kinds.values()]
          .filter(
            (k) =>
              k.parents.includes("server") &&
              !SERVER_DETECTORS.has(k.kind) &&
              !["vms.archive/1", "vms.server/1", "vms.volume/1", "vms.script/1"].some((p) => k.implements?.includes(p)),
          )
          .map((k) => k.kind);
        return [
          main,
          ...(fill && !fill.inside.has(groupId("nofolder", node.id)) ? [] : [{ ...free, unsure: filling }]),
          ...(slice === "all" && services.length
            ? [ownGroup("svcs", node, { kind: services.join(",") }, onServers.join(",") || undefined)]
            : []),
        ];
      }
      if (isDomain(node) && from === "archives") return archiveSections(node);
      if (isDomain(node) && from === "servers") {
        const stores = slice !== "acfa" && (!archives || archives.some((a) => !a.parentId && a.domainId === node.id));
        const own: Section[] = [
          { ...main, only: isServer, part: slice !== "srv" },
          ...(stores ? [{ ref: { layout: "archives", id: node.id }, only: isArchive }] : []),
        ];
        // Группа видна и пустой
        const id = unallocId(node.id);
        const groups: Section = {
          ref: { layout: from, id },
          group: groupNode(id, "unalloc", names.unalloc, node.id),
          lone: true,
        };
        if (slice === "srv") return [...own, groups];
        const norec = ownGroup("norec", node, unbound);
        return [...own, groups, norec, { ...main, only: (n) => !isPlace(n) }];
      }
      // Хранилища сервера — из их раскладки
      if (isServer(node) && from === "servers" && slice !== "acfa")
        return [
          { ...main, only: (n) => isCamera(n.kind) },
          { ...main, part: true, only: (n) => !isCamera(n.kind) && !inView(n, "sys") && !isUnknown(n) },
          { ref: { layout: "archives", id: node.id } },
          ...gpuSection(node),
          { ...main, part: true, only: (n) => !isCamera(n.kind) && inView(n, "sys") },
          { ...main, part: true, only: (n) => !isCamera(n.kind) && isUnknown(n) },
        ];
      return [main];
    },
  };
}

function groupNode(id: string, kind: string, name: string, parentId: string | null): TreeNode {
  return { id, kind, name, parentId, hasChildren: true, group: true };
}
