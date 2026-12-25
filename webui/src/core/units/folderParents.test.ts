import { expect, test } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { withParents } from "./folderParents";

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

test("чужие переносы на сервере сложились с планом в круг: ни одна папка не оказывается внутри себя", () => {
  // На сервере m → a → x, в плане a — внутри m, m ещё была в корне, а x уехала в a
  const served = [folder("m", null), folder("a", "m"), folder("x", "a")];
  const planned = (uid: string, to: string | null) => ({
    base: folder(uid, null),
    edits: [{ path: ["parentId"], value: to }],
  });
  const now = withParents(served, [planned("m", "a"), planned("a", "x")]);
  const up = new Map(now.map((f) => [f.uid, f.parentId]));
  for (const { uid } of now) {
    const seen = new Set<string>();
    for (let at: string | null | undefined = uid; at; at = up.get(at)) {
      expect(seen.has(at), `${uid} внутри себя`).toBe(false);
      seen.add(at);
    }
  }
});
