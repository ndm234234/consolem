import { compareText } from "../../core/i18n/compare";
import type { TreeNode } from "../../core/api/gen/contract.schemas";
import { unitNode, type BranchRef } from "../../core/units/queries";
import { refKey, type Branches } from "../branchReader";
import type { Row } from "../rows";
import type { DetectorRow } from "./rows";
import type { InputRow } from "./useDetectors";

const PREFIX = "detk:";
const ALL = `${PREFIX}*`;
/** Строка группы «Входы»: только раскрывается, списка детекторов не открывает */
const INPUTS = "detinputs:";
export const kindRowId = (kind: string | null) => (kind === null ? ALL : PREFIX + kind);
/** Какой вид выбирает строка; undefined — это не строка вида. */
export function kindOfRow(id: string): string | null | undefined {
  if (!id.startsWith(PREFIX)) return undefined;
  return id === ALL ? null : id.slice(PREFIX.length);
}

/** Дерево «Детекторы» без папок: «Все детекторы», виды, под видом — детекторы по камерам. */
export function kindRows(
  list: readonly DetectorRow[],
  kindOf: (row: DetectorRow) => string,
  allName: string,
  branches: Branches,
  isOpen: (id: string) => boolean,
  open: string | null,
  inputs: { rows: readonly InputRow[]; name: string; isCamera: (owner: InputRow["owner"]) => boolean } = {
    rows: [],
    name: "",
    isCamera: () => false,
  },
  /** Чего фильтр списка не оставил, то бледное, и вид без единого детектора — тоже; tip говорит почему */
  filter: { fits: (row: DetectorRow) => boolean; tip: string } = { fits: () => true, tip: "" },
) {
  const rows: Row[] = [];
  const wanted: BranchRef[] = [];
  const group = (id: string, name: string, hasChildren: boolean): TreeNode => ({
    id,
    kind: id === ALL ? "detall" : "detkind",
    name,
    parentId: null,
    hasChildren,
    group: true,
  });
  const add = (node: TreeNode, count: number | undefined, at: boolean, hollow = false) =>
    rows.push({
      type: "node",
      key: `/${node.id}`,
      level: 0,
      node,
      parentKey: null,
      expandable: node.hasChildren,
      open: at,
      count,
      ...(hollow && { hollow, label: { icon: "det", name: node.name, tip: `${node.name}\n${filter.tip}` } }),
    });
  if (list.length) add(group(ALL, allName, false), list.length, false, !list.some(filter.fits));
  const kinds = new Map<string, DetectorRow[]>();
  for (const row of list) {
    const kind = kindOf(row);
    const own = kinds.get(kind);
    if (own) own.push(row);
    else kinds.set(kind, [row]);
  }
  const compare = (a: string, b: string) => compareText(a, b, true);
  for (const [kind, own] of [...kinds].sort(([a], [b]) => compareText(a, b))) {
    const id = PREFIX + kind;
    const unfolded = isOpen(id) || own.some((r) => r.unit.uid === open);
    add(group(id, kind, true), own.length, unfolded, !own.some(filter.fits));
    if (!unfolded) continue;
    const camera = ({ owner, onServer }: DetectorRow) => (onServer ? "" : (owner?.name ?? ""));
    const sorted = own.toSorted((a, b) => compare(camera(a), camera(b)) || compare(a.unit.name, b.unit.name));
    for (const row of sorted) {
      const { unit, owner, onServer } = row;
      const key = `/${id}/${unit.uid}`;
      const ref = { layout: "folders", id: unit.uid };
      const expandable = unit.hasChildren === true && !onServer;
      const at = expandable && isOpen(unit.uid);
      const many = own.filter((r) => r.owner === owner).length > 1;
      // Камера — главное; имя детектора нужно, когда камера повторяется
      const label = onServer
        ? { icon: "server", name: unit.name, also: owner?.name }
        : { icon: "camera", name: owner?.name ?? unit.name, ...(owner && many && { also: unit.name }) };
      const pale = !filter.fits(row);
      const tip = [owner?.name, unit.name].filter(Boolean).join(" · ") + (pale ? `\n${filter.tip}` : "");
      rows.push({
        type: "node",
        key,
        level: 1,
        node: { ...unitNode(unit) },
        parentKey: `/${id}`,
        expandable,
        open: at,
        count: branches.get(refKey(ref))?.count,
        ...(pale && { pale }),
        label: { ...label, tip },
      });
      if (!at) continue;
      wanted.push(ref);
      for (const node of branches.get(refKey(ref))?.nodes ?? [])
        rows.push({
          type: "node",
          key: `${key}/${node.id}`,
          level: 2,
          node,
          parentKey: key,
          expandable: false,
          open: false,
          count: undefined,
        });
    }
  }
  if (inputs.rows.length) {
    const unfolded = isOpen(INPUTS) || inputs.rows.some((r) => r.unit.uid === open);
    rows.push({
      type: "node",
      key: `/${INPUTS}`,
      level: 0,
      node: {
        id: INPUTS,
        kind: "detinputs",
        name: inputs.name,
        parentId: null,
        hasChildren: true,
        group: true,
        icon: "sensor",
      },
      parentKey: null,
      expandable: true,
      open: unfolded,
      count: inputs.rows.length,
    });
    if (unfolded) {
      const sorted = inputs.rows.toSorted(
        (a, b) => compare(a.owner.name, b.owner.name) || compare(a.unit.name, b.unit.name),
      );
      for (const { unit, owner } of sorted)
        rows.push({
          type: "node",
          key: `/${INPUTS}/${unit.uid}`,
          level: 1,
          node: { ...unitNode(unit), hasChildren: false },
          parentKey: `/${INPUTS}`,
          expandable: false,
          open: false,
          count: undefined,
          label: {
            icon: inputs.isCamera(owner) ? "camera" : "channel",
            name: owner.name,
            also: unit.name,
            tip: `${owner.name} · ${unit.name}`,
          },
        });
    }
  }
  return { rows, wanted };
}
