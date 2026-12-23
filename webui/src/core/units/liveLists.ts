import type { TreeNode, Unit } from "../api/gen/contract.schemas";

/** Где в списках из кэша лежат объекты: сам список, страницы списка, страницы с узлами дерева. */
interface Page {
  items?: unknown[];
  found?: unknown[];
  /** Устройства, в которых стоят объекты страницы */
  parents?: unknown[];
  /** «Со всеми вложенными»: какие папки прочитаны */
  folders?: string[];
  /** …и домен, если прочитаны его объекты без папки */
  loose?: string;
}
type Patch = (unit: Unit, node: TreeNode) => TreeNode;
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isUnit = (x: unknown): x is Unit => isObject(x) && "uid" in x && "properties" in x;
const isFound = (x: unknown): x is { node: TreeNode } => isObject(x) && isObject(x["node"]);
const pagesOf = (data: unknown) => (isObject(data) && Array.isArray(data["pages"]) ? (data["pages"] as Page[]) : []);
const uidOf = (x: unknown) => (isUnit(x) ? x.uid : isFound(x) ? x.node.id : null);

/** Какие объекты показывает список. */
export function uidsIn(data: unknown): string[] {
  const rows: unknown[] = Array.isArray(data) ? data : pagesOf(data).flatMap((p) => p.items ?? p.found ?? []);
  return rows.flatMap((x) => uidOf(x) ?? []);
}

/** Папки, которые список прочитал, пустые тоже: «со всеми вложенными» читает ветку за веткой. */
export const foldersIn = (data: unknown): string[] => pagesOf(data).flatMap((p) => p.folders ?? []);
/** Домен, чьи объекты без папки есть в списке. */
export const looseIn = (data: unknown): string | undefined => pagesOf(data).find((p) => p.loose)?.loose;

/** Устройства, в которых стоят объекты списка: регистратор камеры, контроллер датчика. */
export function parentsIn(data: unknown): string[] {
  const units: unknown[] = Array.isArray(data)
    ? data
    : pagesOf(data).flatMap((p) => [...(p.items ?? []), ...(p.parents ?? [])]);
  return units.flatMap((x) => (isUnit(x) ? (x.parentId ?? []) : []));
}

/** Список с новыми данными объектов; ничего не изменилось — та же ссылка. */
export function withFresh(data: unknown, units: ReadonlyMap<string, Unit>, patch: Patch): unknown {
  if (!uidsIn(data).some((uid) => units.has(uid))) return data;
  const row = (x: unknown) => {
    const fresh = units.get(uidOf(x) ?? "");
    if (!fresh) return x;
    return isFound(x) ? { ...x, node: patch(fresh, x.node) } : fresh;
  };
  if (Array.isArray(data)) return data.map(row);
  const pages = pagesOf(data).map((p) => ({
    ...p,
    ...(p.items && { items: p.items.map(row) }),
    ...(p.found && { found: p.found.map(row) }),
  }));
  return { ...(data as object), pages };
}
