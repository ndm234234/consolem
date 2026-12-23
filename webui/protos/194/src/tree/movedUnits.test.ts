import { expect, test } from "vitest";
import type { TreeNode, Unit } from "../core/api/gen/contract.schemas";
import { withMoved } from "./movedUnits";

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
