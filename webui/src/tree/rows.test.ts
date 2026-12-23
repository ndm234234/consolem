import { expect, test } from "vitest";
import type { TreeNode } from "../core/api/gen/contract.schemas";
import type { Branch } from "./branchReader";
import { buildRows, type Row, type TreeShape } from "./rows";

const node = (id: string, hasChildren = false): TreeNode => ({ id, kind: "x", name: id, parentId: null, hasChildren });
const branch = (nodes: TreeNode[], rest: Partial<Branch> = {}): Branch => ({
  nodes,
  state: "ready",
  more: false,
  busy: false,
  stuck: false,
  count: undefined,
  ...rest,
});
const shape: TreeShape = {
  root: { layout: "l", id: null },
  sectionsOf: (n, layout) => [{ ref: { layout, id: n.id } }],
  shows: () => true,
  canOpen: () => true,
  holds: () => false,
  takes: () => true,
  noteOf: () => null,
  sort: (nodes) => nodes,
  hollow: () => false,
  tail: null,
};
const show = (rows: Row[]) =>
  rows.map(
    (r) => `${" ".repeat(r.level)}${r.type === "node" ? r.node.id : r.type === "more" ? `more:${r.state}` : r.type}`,
  );
const build = (
  branches: Record<string, Branch>,
  open: string[] = [],
  own: Partial<TreeShape> = {},
  pinned: Record<string, TreeNode> = {},
) =>
  buildRows(
    { ...shape, ...own },
    new Map(Object.entries(branches)),
    (id) => open.includes(id),
    new Map(Object.entries(pinned).map(([key, node]) => [key, [node]])),
  );

test("ветка не прочитана — место под строки; читается она и больше ничего", () => {
  const { rows, wanted } = build({ "l|": branch([node("a", true), node("b", true)]) }, ["a"]);
  expect(show(rows)).toEqual(["a", " skeleton", " skeleton", " skeleton", "b"]);
  expect(wanted.map((w) => w.id)).toEqual([null, "a"]);
});

test("раскрытое внутри закрытого не читается", () => {
  const { wanted } = build({ "l|": branch([node("a", true)]), "l|a": branch([node("b", true)]) }, ["b"]);
  expect(wanted.map((w) => w.id)).toEqual([null]);
});

test("есть ещё страницы, отказ — строка в конце ветки", () => {
  expect(show(build({ "l|": branch([node("a")], { more: true }) }).rows)).toEqual(["a", "more:ready"]);
  expect(show(build({ "l|": branch([], { state: "failed" }) }).rows)).toEqual(["more:failed"]);
});

test("объект на непрочитанной странице виден и не двоится, когда страница пришла", () => {
  const pinned = { "l|": node("z") };
  expect(show(build({ "l|": branch([node("a")], { more: true }) }, [], {}, pinned).rows)).toEqual([
    "a",
    "z",
    "more:asks",
  ]);
  expect(show(build({ "l|": branch([node("a"), node("z")], { more: true }) }, [], {}, pinned).rows)).toEqual([
    "a",
    "z",
    "more:ready",
  ]);
  expect(show(build({ "l|": branch([node("a")]) }, [], {}, pinned).rows)).toEqual(["a"]);
});

test("пустой группы консоли нет на экране, но она читается", () => {
  const group = node("g:a", true);
  const own: Partial<TreeShape> = {
    sectionsOf: (n, layout) => [{ ref: { layout, id: n.id } }, { group, ref: { layout, id: "g:a" } }],
  };
  const tree = { "l|": branch([node("a")]), "l|a": branch([]) };
  const empty = build({ ...tree, "l|g:a": branch([]) }, ["a"], own);
  expect(show(empty.rows)).toEqual(["a"]);
  expect(empty.wanted.map((w) => w.id)).toContain("g:a");
  const full = build({ ...tree, "l|g:a": branch([node("c")]) }, ["a", "g:a"], own);
  expect(show(full.rows)).toEqual(["a", " g:a", "  c"]);
});

test("ветка читается — групп под ней нет: ответ сдвинул бы их; читаются они сразу", () => {
  const group = node("g:a", true);
  const own: Partial<TreeShape> = {
    sectionsOf: (n, layout) =>
      n.id === "a"
        ? [
            { ref: { layout, id: "a" }, part: true, only: (x) => x.id === "b" },
            { group, ref: { layout, id: "g:a" } },
            { ref: { layout, id: "a" }, only: (x) => x.id === "c" },
          ]
        : [],
  };
  const top = { "l|": branch([node("a", true), node("z")]) };
  const waits = build(top, ["a", "g:a"], own);
  expect(show(waits.rows)).toEqual(["a", " skeleton", " skeleton", " skeleton", "z"]);
  expect(waits.wanted.map((w) => w.id)).toEqual([null, "a", "g:a", "a"]);
  // Группа читает свою ветку: под собой места для чужих строк она не держит
  const read = build({ ...top, "l|a": branch([node("b"), node("c")]) }, ["a"], own);
  expect(show(read.rows)).toEqual(["a", " b", " g:a", " c", "z"]);
  // Отказ — не ожидание: группы видны
  const failed = build({ ...top, "l|a": branch([], { state: "failed" }) }, ["a"], own);
  expect(show(failed.rows)).toEqual(["a", " g:a", " more:failed", "z"]);
  const again = build({ ...top, "l|a": branch([], { state: "failed", busy: true }) }, ["a"], own);
  expect(show(again.rows)).toEqual(["a", " g:a", " more:busy", "z"]);
});

test("группа из ветки своих соседей до ответа не видна: есть ли она, скажет он", () => {
  const ref = { layout: "l", id: "a" };
  const own: Partial<TreeShape> = {
    sectionsOf: (n) =>
      n.id === "a" ? [{ ref, group: node("g:a", true), part: true, only: (x) => x.id === "b" }, { ref }] : [],
  };
  const top = { "l|": branch([node("a", true)]) };
  expect(show(build(top, ["a"], own).rows)).toEqual(["a", " skeleton", " skeleton", " skeleton"]);
  expect(show(build({ ...top, "l|a": branch([node("c")]) }, ["a"], own).rows)).toEqual(["a", " c"]);
});

test("области читаются — группы под ними нет, а её ветки читаются сразу", () => {
  const own: Partial<TreeShape> = { tail: { group: node("t", true), sections: [{ ref: { layout: "l", id: "u:a" } }] } };
  const waits = build({ "l|u:a": branch([node("c")]) }, ["t"], own);
  expect(show(waits.rows)).toEqual(["skeleton", "skeleton", "skeleton"]);
  expect(waits.wanted.map((w) => w.id)).toEqual([null, "u:a"]);
  // Область раскрыта, а её ветка читается: ответ встанет над группой
  const top = { "l|": branch([node("a", true)]), "l|u:a": branch([node("c")]) };
  expect(show(build(top, ["a", "t"], own).rows)).toEqual(["a", " skeleton", " skeleton", " skeleton"]);
  const read = build({ ...top, "l|a": branch([node("b", true)]) }, ["a", "b", "t"], own);
  expect(show(read.rows)).toEqual(["a", " b", "  skeleton", "  skeleton", "  skeleton", "t", " c"]);
});
