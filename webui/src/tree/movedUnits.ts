import { useShallow } from "zustand/react/shallow";
import type { TreeNode, Unit } from "../core/api/gen/contract.schemas";
import { same, shown, type Draft } from "../core/draft/draft";
import { drafts, editUnit, useDrafts } from "../core/draft/drafts";
import { readBranch, unitNode } from "../core/units/queries";
import type { Branches } from "./branchReader";
import type { FolderMove } from "./folderMoves";
import { groupId } from "./shape";
import type { Fill } from "./useSliceFill";

const FOLDERS = ["folders"];

/** Папки объекта с черновиком. */
export const foldersOf = (unit: Unit, draft = drafts.getState().drafts[unit.uid]) =>
  (shown(unit, draft, FOLDERS) ?? []) as readonly string[];

/** Папки — в черновик. Те же в другом порядке — не правка. */
export function setFolders(unit: Unit, next: readonly string[]) {
  const was = drafts.getState().drafts[unit.uid]?.base.folders ?? unit.folders ?? [];
  editUnit(unit, FOLDERS, same(was.toSorted(), next.toSorted()) ? was : next);
}

/** Черновики, которые перекладывают объекты по папкам. */
export const useMoved = () =>
  useDrafts(useShallow((s) => Object.values(s.drafts).filter((d) => d.edits.some((e) => e.path[0] === "folders"))));

/** Содержимое папки, домена или «Без папки» с учётом черновика. seen — строки папок, которые дерево уже прочитало. */
export function withMoved(
  place: string,
  nodes: readonly TreeNode[],
  moved: readonly Draft[],
  folders: readonly FolderMove[] = [],
  seen?: ReadonlyMap<string, TreeNode>,
): TreeNode[] {
  const out = new Set<string>();
  const added: TreeNode[] = [];
  const filled = new Set<string>();
  for (const draft of moved) {
    const { base } = draft;
    const now = foldersOf(base, draft);
    const isIn = isAt(base, now, place);
    if (isIn && !nodes.some((n) => n.id === base.uid)) added.push(unitNode(base));
    if (!isIn && isAt(base, base.folders ?? [], place)) out.add(base.uid);
    for (const uid of now) filled.add(uid);
  }
  const inner: TreeNode[] = [];
  for (const { folder, to } of folders) {
    filled.add(to);
    if (to !== place) out.add(folder.uid);
    else if (!nodes.some((n) => n.id === folder.uid))
      // Есть ли что внутри, знает только прочитанная строка
      inner.push(seen?.get(folder.uid) ?? { ...unitNode(folder), hasChildren: true });
  }
  const kept = nodes.filter((n) => !out.has(n.id));
  // Папки стоят перед объектами
  const [first] = inner;
  const at = first ? kept.findLastIndex((n) => n.kind === first.kind) + 1 : 0;
  return [...kept.slice(0, at), ...inner, ...kept.slice(at), ...added].map((n) =>
    filled.has(n.id) && !n.hasChildren ? { ...n, hasChildren: true } : n,
  );
}
function isAt({ parentId, domainId }: Unit, folders: readonly string[], place: string): boolean {
  const loose = parentId === null && domainId !== undefined && place === groupId("nofolder", domainId ?? "");
  return folders.includes(place) || (loose && !folders.length);
}

/** Ветки дерева с учётом черновика. */
export function moveNodes(branches: Branches, moved: readonly Draft[], folders: readonly FolderMove[] = []): Branches {
  if (!moved.length && !folders.length) return branches;
  const ids = new Set(folders.map((m) => m.folder.uid));
  const seen = new Map(
    [...branches].flatMap(([key, { nodes }]) =>
      ids.size && key.startsWith("folders|")
        ? nodes.flatMap((n): [string, TreeNode][] => (ids.has(n.id) ? [[n.id, n]] : []))
        : [],
    ),
  );
  return new Map(
    [...branches].map(([key, branch]) => {
      const [layout, id = ""] = key.split("|");
      const own = layout === "folders" && branch.state === "ready";
      return [key, own ? { ...branch, nodes: withMoved(id, branch.nodes, moved, folders, seen) } : branch];
    }),
  );
}

/** Чтение ветки, в которой объекты и папки стоят по черновику: галочка папки берёт то, что в ней видно. */
export const plannedBranch =
  (moved: readonly Draft[], folders: readonly FolderMove[]): typeof readBranch =>
  async (ref, cursor) => {
    const page = await readBranch(ref, cursor);
    if (ref.layout !== "folders") return page;
    const items = withMoved(ref.id ?? "", page.items, moved, folders);
    // Переложенное сюда — один раз, на первой странице
    const own = new Set(page.items.map((n) => n.id));
    return { ...page, items: cursor === null ? items : items.filter((n) => own.has(n.id)) };
  };

/** Что срез прочитал, с черновиком: папка, в которую положили объект среза или папку с ними, больше не пуста. */
export function fillWith(
  fill: Fill | null,
  moved: readonly Draft[],
  folders: readonly FolderMove[],
  pathOf: (folder: string) => readonly string[],
  isOfSlice: (kind: string) => boolean,
): Fill | null {
  if (!fill || (!moved.length && !folders.length)) return fill;
  const inside = new Set(fill.inside);
  const nested = new Set(fill.nested);
  const add = (folder: string) => {
    for (const uid of pathOf(folder)) inside.add(uid);
  };
  for (const draft of moved) if (isOfSlice(draft.base.kind)) foldersOf(draft.base, draft).forEach(add);
  for (const { folder, to } of folders) {
    nested.add(to);
    if (inside.has(folder.uid)) add(to);
  }
  return { ...fill, inside, nested };
}
