import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { pairClashes } from "./clash";

const unit = (uid: string, parentId: string, properties: Record<string, unknown>) =>
  ({ uid, kind: "det", name: uid, parentId, properties }) as Unit;
const face = (uid: string, camera: string, analyticsKind: string, more: Record<string, unknown> = {}) =>
  unit(uid, camera, { detectorKind: "other", analyticsKind, ...more });
const own = (uid: string, camera: string, template: string) =>
  unit(uid, camera, { builtin: true, detectorKind: "other", template });
const option = (template: string, conflicts: string[] = []) => ({ template, conflicts });
const cameras = new Map(
  [
    unit("c1", "d", { serverId: "s1", detectorOptions: [option("a", ["b"]), option("b"), option("c")] }),
    unit("c2", "d", { serverId: "s1", detectorOptions: [option("b")] }),
    unit("c3", "d", { serverId: "s2" }),
  ].map((c) => [c.uid, c]),
);
const found = (...list: Unit[]) =>
  [...pairClashes(list, { cameras, conflictsOf: () => ({ faceTV: ["faceVA"] }) })].map(([uid, r]) => `${uid}-${r.uid}`);

test("виды лиц одного сервера мешают друг другу в обе стороны, даже на разных камерах", () => {
  expect(found(face("x", "c1", "faceTV"), face("y", "c2", "faceVA"))).toEqual(["x-y", "y-x"]);
  expect(found(face("x", "c1", "faceVA"), face("y", "c2", "faceVA"))).toEqual([]);
});

test("на разных серверах не мешают; свой сервер детектора важнее сервера камеры", () => {
  expect(found(face("x", "c1", "faceTV"), face("y", "c3", "faceVA"))).toEqual([]);
  expect(found(face("x", "c1", "faceTV"), face("y", "c3", "faceVA", { serverId: "s1" }))).toEqual(["x-y", "y-x"]);
});

test("встроенные: несовместимость называет камера, и только на ней самой", () => {
  expect(found(own("x", "c1", "a"), own("y", "c1", "b"), own("z", "c1", "c"))).toEqual(["x-y", "y-x"]);
  expect(found(own("x", "c1", "a"), own("y", "c2", "b"))).toEqual([]);
});
