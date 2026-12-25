import { expect, test } from "vitest";
import type { TreeNode, Unit } from "../core/api/gen/contract.schemas";
import { fillWith, moveNodes, withMoved } from "./movedUnits";

const unit = { uid: "c", kind: "camera", name: "К", parentId: null, domainId: "d", folders: ["a"], properties: {} };
const base = unit as unknown as Unit;
const node = (id: string) => ({ id, hasChildren: false }) as TreeNode;
const move = (value: string[]) => [{ base, edits: [{ path: ["folders"], value }] }];
const ids = (place: string, nodes: string[], to: string[]) =>
  withMoved(place, nodes.map(node), move(to)).map((n) => n.id);

test("переложенный в черновике объект виден в новой папке", () => {
  expect(ids("a", ["c", "x"], ["b"])).toEqual(["x"]);
  expect(ids("b", [], ["b"])).toEqual(["c"]);
  expect(ids("b", ["c"], ["a", "b"])).toEqual(["c"]);
  expect(ids("nofolder:d", [], [])).toEqual(["c"]);
  expect(ids("other", ["c"], ["b"])).toEqual(["c"]);
  expect(withMoved("top", [node("b")], move(["b"]))[0]?.hasChildren).toBe(true);
});

const folder = { ...unit, uid: "f", kind: "folder", folders: undefined } as unknown as Unit;
const row = (id: string, kind: string, hasChildren = false) => ({ id, kind, hasChildren }) as TreeNode;

test("папка, которую переносят в плане: новая строка — после папок, до объектов; старой нет", () => {
  const to = [{ folder, to: "b" }];
  const place = (id: string, nodes: TreeNode[]) => withMoved(id, nodes, [], to).map((n) => n.id);
  expect(place("b", [row("x", "folder"), row("cam", "camera")])).toEqual(["x", "f", "cam"]);
  expect(place("a", [row("f", "folder"), row("cam", "camera")])).toEqual(["cam"]);
  // Второй раз не добавлена: сервер перенёс, а черновик ещё открыт
  expect(place("b", [row("f", "folder")])).toEqual(["f"]);
  // Папка-цель больше не пустая
  expect(withMoved("d", [row("b", "folder")], [], to)[0]?.hasChildren).toBe(true);
});

test("папка едет со своей прочитанной строкой: пустая остаётся пустой", () => {
  const branch = (nodes: TreeNode[]) => ({ nodes, state: "ready" });
  const read = new Map([
    ["folders|a", branch([row("f", "folder", false)])],
    ["folders|b", branch([row("cam", "camera")])],
  ]) as unknown as Parameters<typeof moveNodes>[0];
  const now = moveNodes(read, [], [{ folder, to: "b" }]);
  expect(now.get("folders|a")?.nodes).toEqual([]);
  expect(now.get("folders|b")?.nodes.map((n) => [n.id, n.hasChildren])).toEqual([
    ["f", false],
    ["cam", false],
  ]);
});

test("срез: папка с его объектами по плану не пуста вместе с папками над ней", () => {
  const fill = { inside: new Set(["f"]), nested: new Set<string>() } as unknown as NonNullable<
    Parameters<typeof fillWith>[0]
  >;
  const path = (id: string) => (id === "b" ? ["top", "b"] : [id]);
  const now = fillWith(fill, [], [{ folder, to: "b" }], path, () => true);
  expect([...(now?.inside ?? [])].toSorted()).toEqual(["b", "f", "top"]);
  expect([...(now?.nested ?? [])]).toEqual(["b"]);
  expect(fillWith(fill, move(["b"]), [], path, () => false)?.inside).toEqual(new Set(["f"]));
  expect(fillWith(fill, move(["b"]), [], path, () => true)?.inside).toEqual(new Set(["f", "top", "b"]));
});
