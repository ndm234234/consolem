import { useShallow } from "zustand/react/shallow";
import type { TreeNode, Unit } from "../core/api/gen/contract.schemas";
import { same, shown, type Draft } from "../core/draft/draft";
import { drafts, editUnit, useDrafts } from "../core/draft/drafts";
import { unitNode } from "../core/units/queries";
import type { Branches } from "./branchReader";
import { groupId } from "./shape";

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

/** Содержимое папки или «Без папки» с учётом черновика. */
export function withMoved(place: string, nodes: readonly TreeNode[], moved: readonly Draft[]): TreeNode[] {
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
  return [
    ...nodes.filter((n) => !out.has(n.id)).map((n) => (filled.has(n.id) ? { ...n, hasChildren: true } : n)),
    ...added,
  ];
}
function isAt({ parentId, domainId }: Unit, folders: readonly string[], place: string): boolean {
  const loose = parentId === null && domainId !== undefined && place === groupId("nofolder", domainId ?? "");
  return folders.includes(place) || (loose && !folders.length);
}

/** Ветки дерева с учётом черновика. */
export function moveNodes(branches: Branches, moved: readonly Draft[]): Branches {
  if (!moved.length) return branches;
  return new Map(
    [...branches].map(([key, branch]) => {
      const [layout, id = ""] = key.split("|");
      const own = layout === "folders" && branch.state === "ready";
      return [key, own ? { ...branch, nodes: withMoved(id, branch.nodes, moved) } : branch];
    }),
  );
}
