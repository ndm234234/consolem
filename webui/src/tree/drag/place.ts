import type { Unit } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";
import { isFoldered, isMovableFolder, isOf } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { parentOf } from "../../core/units/folderParents";
import { foldersOf } from "../movedUnits";
import type { NodeRow, Row } from "../rows";

type Kinds = Pick<System, "kinds" | "can">;
/** Куда кладут: строка дерева */
export interface Place {
  id: string;
  kind: string;
  domainId: string | null | undefined;
  /** Папка и папки над ней: с черновиком и на сервере */
  path?: readonly string[] | undefined;
  onServer?: readonly string[] | undefined;
}

/** Почему это сюда не положить; null — можно. Одно правило для «Вставить сюда» и для переноса мышью. */
export function placeRefusal(
  system: Kinds,
  first: Unit,
  { id, kind, domainId, path, onServer }: Place,
): MessageKey | null {
  const isFolder = (k: string) => isOf(system, k, "core.folder/1");
  const other = domainId !== undefined && domainId !== first.domainId;
  if (!isFolder(first.kind)) return !isFolder(kind) ? "tree.menu.onlyFolder" : other ? "tree.cut.other" : null;
  if (isOf(system, kind, "core.domain/1")) {
    if (id !== first.domainId) return "tree.cut.other";
    return (parentOf(first) ?? id) === id ? "tree.cut.root" : null;
  }
  if (!isFolder(kind)) return "tree.cut.onlyPlace";
  if (parentOf(first) === id) return "tree.cut.here";
  if (first.uid === id || other || path?.includes(first.uid)) return "tree.cut.self";
  // В плане папка-цель уже не внутри переносимой, а на сервере — ещё там: без того переноса сервер этот не примет
  return onServer?.includes(first.uid) ? "tree.move.applyFirst" : null;
}

/** Что из взятого переносят: объекты папок или одну папку. grabbed — строка, которую тянут; pathOf — папка и папки над
 * ней. */
export function pickMovable(
  system: Kinds,
  units: readonly Unit[],
  grabbed: string,
  pathOf: (folder: string) => readonly string[],
): { list: Unit[]; folder: boolean } | { refusal: MessageKey } {
  const folders = units.filter((u) => isMovableFolder(system, u.kind));
  if (folders.length) {
    // Галочка у папки отмечает и всё, что в ней: тянут саму папку — оно едет вместе с ней
    const own = folders.find((u) => u.uid === grabbed);
    const isInside = (u: Unit) =>
      (folders.includes(u) ? [u.uid] : foldersOf(u)).some((f) => pathOf(f).includes(grabbed));
    if (own && units.every((u) => u === own || isInside(u))) return { list: [own], folder: true };
    return { refusal: "tree.drag.mixed" };
  }
  const objects = units.filter((u) => isFoldered(system, u));
  // Взятая строка сама в папки не входит (камера под IP-сервером): без неё уехало бы не то, что тянут
  return objects.some((u) => u.uid === grabbed) ? { list: objects, folder: false } : { refusal: "tree.drag.what" };
}

const isContainer = (system: Kinds, { node }: NodeRow) =>
  node.kind === "nofolder" || isOf(system, node.kind, "core.folder/1");

/** Папка или «Без папки», внутри которой стоит строка. */
function containerOf(system: Kinds, byKey: ReadonlyMap<string, NodeRow>, row: NodeRow): NodeRow | null {
  for (let key = row.parentKey; key !== null;) {
    const parent = byKey.get(key);
    if (!parent) break;
    if (isContainer(system, parent)) return parent;
    key = parent.parentKey;
  }
  return null;
}
// Мышь движется над деревом в тысячи строк: указатель по ключу строим один раз на строки
const INDEX = new WeakMap<readonly Row[], ReadonlyMap<string, NodeRow>>();
function nodesByKey(rows: readonly Row[]): ReadonlyMap<string, NodeRow> {
  const known = INDEX.get(rows);
  if (known) return known;
  const map = new Map(rows.flatMap((r): [string, NodeRow][] => (r.type === "node" ? [[r.key, r]] : [])));
  INDEX.set(rows, map);
  return map;
}

/** Какая строка принимает, когда мышь над этой: объект внутри папки отдаёт её папке. */
export function targetRow(system: Kinds, rows: readonly Row[], row: Row | undefined): NodeRow | null {
  if (row?.type !== "node") return null;
  if (isContainer(system, row) || isOf(system, row.node.kind, "core.domain/1")) return row;
  return containerOf(system, nodesByKey(rows), row) ?? row;
}

/** Из какой папки переносят каждый объект; null — ни из какой: папку, которую человек не видел, не убирают. */
export function sourcesOf(
  system: Kinds,
  rows: readonly Row[],
  grabbed: NodeRow,
  units: readonly { uid: string; folders: readonly string[] }[],
): Map<string, string | null> {
  const byKey = nodesByKey(rows);
  const at = containerOf(system, byKey, grabbed);
  const here = at && at.node.kind !== "nofolder" ? at.node.id : null;
  const seen = new Map<string, string[]>();
  for (const row of byKey.values()) {
    const folder = containerOf(system, byKey, row)?.node.id;
    if (folder !== undefined) seen.set(row.node.id, [...(seen.get(row.node.id) ?? []), folder]);
  }
  return new Map(
    units.map(({ uid, folders }) => {
      // Строку «Без папки» тянут — убирать неоткуда
      if (uid === grabbed.node.id && at?.node.kind === "nofolder") return [uid, null];
      const from =
        here !== null && folders.includes(here)
          ? here
          : (seen.get(uid)?.find((f) => folders.includes(f)) ?? (folders.length === 1 ? (folders[0] ?? null) : null));
      return [uid, from];
    }),
  );
}

/** Папки объекта после переноса. target null — «Без папки»; add — прежние остаются. */
export function nextFolders(was: readonly string[], from: string | null, target: string | null, add: boolean) {
  if (target === null) return [];
  const kept = add ? was : was.filter((f) => f !== from);
  return kept.includes(target) ? [...kept] : [...kept, target];
}
