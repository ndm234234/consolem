import { expect, test } from "vitest";
import type { Unit } from "../core/api/gen/contract.schemas";
import { folderPlan, leaving, withParents } from "./folderMoves";

const folder = (uid: string, parentId: string | null) =>
  ({ uid, kind: "folder", name: uid.toUpperCase(), parentId, domainId: "d", properties: {} }) as unknown as Unit;
/** a → b → c, отдельно x */
const all = [folder("a", null), folder("b", "a"), folder("c", "b"), folder("x", null)];
const move = (uid: string, to: string | null) => ({
  base: all.find((f) => f.uid === uid) ?? folder(uid, null),
  edits: [{ path: ["parentId"], value: to }],
});
const parents = (...moved: ReturnType<typeof move>[]) =>
  Object.fromEntries(withParents(all, moved).map((f) => [f.uid, f.parentId]));
const step = (id: string, kind = "folder") => ({ id, kind, name: id.toUpperCase() });

test("папка стоит, где по плану, остальные — на месте", () => {
  expect(parents()).toEqual({ a: null, b: "a", c: "b", x: null });
  expect(parents(move("b", "x"))).toEqual({ a: null, b: "x", c: "b", x: null });
  expect(parents(move("c", null), move("a", "c"))).toEqual({ a: "c", b: "a", c: null, x: null });
});

test("перенос, который стал невозможен, папку из дерева не убирает", () => {
  // Папки-цели больше нет
  expect(parents(move("b", "gone"))).toEqual({ a: null, b: "a", c: "b", x: null });
  // Папка оказалась бы внутри себя: a внутри c, а c — внутри a
  expect(parents(move("a", "c"))).toEqual({ a: null, b: "a", c: "b", x: null });
  // Два переноса вместе дают круг: один виден, другой — нет
  expect(parents(move("a", "x"), move("x", "c"))).toEqual({ a: null, b: "a", c: "b", x: "c" });
});

test("переносы плана: куда папка едет; корень — домен", () => {
  const { moves } = folderPlan(all, [move("c", null), move("x", "a")]);
  expect(moves.map((m) => [m.folder.uid, m.to])).toEqual([
    ["c", "d"],
    ["x", "a"],
  ]);
});

test("сервер уже перенёс, а правка ещё в черновике: перенос в силе — ветки дерева могли не обновиться", () => {
  const now = all.map((f) => (f.uid === "b" ? { ...f, parentId: "x" } : f));
  expect(folderPlan(now, [move("b", "x")]).moves.map((m) => [m.folder.uid, m.to])).toEqual([["b", "x"]]);
  // Невозможный перенос в список не попадает
  expect(folderPlan(all, [move("b", "gone")]).moves).toEqual([]);
});

test("удалить папку, из которой план выносит подпапку, нельзя: сервер удалил бы и её", () => {
  const names = (ids: string[], ...moved: ReturnType<typeof move>[]) => leaving(all, moved, ids).map((f) => f.uid);
  expect(names(["a"], move("c", null))).toEqual(["c"]);
  expect(names(["a"], move("b", "x"), move("c", "x"))).toEqual(["b", "c"]);
  // Остаётся внутри, удаляют другую, переносов нет
  expect(names(["a"], move("c", "a"))).toEqual([]);
  expect(names(["x"], move("c", null))).toEqual([]);
  expect(names(["a"])).toEqual([]);
});

test("путь к объекту — через папки по плану", () => {
  const { rechain } = folderPlan(all, [move("b", "x")]);
  const ids = (chain: { id: string; kind: string; name: string }[]) => rechain(chain).map((s) => s.id);
  expect(ids([step("d", "domain"), step("a"), step("b"), step("c"), step("cam", "camera")])).toEqual([
    "d",
    "x",
    "b",
    "c",
    "cam",
  ]);
  // Без папок и вне домена — как было
  expect(ids([step("d", "domain"), step("srv", "server")])).toEqual(["d", "srv"]);
  expect(ids([step("b")])).toEqual(["b"]);
});
