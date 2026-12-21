import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { allStepsOf, nameBy, NO_CHANGE, opsOf, planOf, type World } from "./plan";

const unit = (uid: string, properties: Record<string, unknown> = {}, more: Partial<Unit> = {}) =>
  ({ uid, kind: "camera", name: uid, parentId: null, domainId: "d", version: "1", properties, ...more }) as Unit;
const world: World = {
  offline: new Set(["lost"]),
  busy: new Set(["b"]),
  archives: new Map([
    ["own", unit("own", {}, { parentId: "s1" })],
    ["net", unit("net")],
  ]),
  has: () => true,
  canRename: () => true,
  kindName: () => "Камера",
  domainOf: (f) => (f === "far" ? "d2" : "d"),
  inFolders: () => true,
  detectors: new Map([["a", new Set(["motion"])]]),
};
const plan = (units: Unit[], values: Record<string, unknown>) => {
  const { targets, skips } = planOf(units, { ...NO_CHANGE, values }, world);
  return {
    to: Object.fromEntries(targets.map((t) => [t.unit.uid, t.item.patch?.properties])),
    skips: skips.map((s) => `${s.unit.uid}:${s.reason}`),
  };
};

test("в план идёт только то, что у объекта другое", () => {
  expect(plan([unit("a"), unit("c", { enabled: false })], { enabled: true })).toEqual({
    to: { c: { enabled: true } },
    skips: [],
  });
});

test("детектор — тем, у кого такого нет; логин с паролем — один шаг", () => {
  const addDetector = { kind: "det", code: "motion", name: "Движение" };
  const change = { ...NO_CHANGE, addDetector, values: { login: "x", password: "y" } };
  const units = [unit("a"), unit("c", { serverId: "lost" })];
  const { targets, skips } = planOf(units, change, world);
  expect(targets.map((x) => `${x.unit.uid}:${x.parts.join("+")}`)).toEqual(["a:login+password"]);
  expect(skips.map((s) => `${s.unit.uid}:${s.reason}`)).toEqual(["c:offline"]);
  const all = allStepsOf(units, change, world);
  expect([...all.keys()]).toEqual(["login", "addDetector"]);
  expect(opsOf(all)).toBe(3);
});

test("без связи и занятые не входят, если им есть что менять", () => {
  const units = [unit("a", { serverId: "lost" }), unit("c", { serverId: "lost", enabled: false }), unit("b")];
  expect(plan(units, { enabled: false })).toEqual({ to: {}, skips: ["a:offline", "b:busy"] });
});

test("архив: хранилище сервера — своим камерам, без записи — «Всегда», снят — «Нет»", () => {
  const units = [unit("a", { serverId: "s1" }), unit("c", { serverId: "s2" })];
  expect(plan(units, { archiveId: "own" })).toEqual({
    to: { a: { archiveId: "own", recordMode: "always" } },
    skips: ["c:foreign"],
  });
  expect(plan([unit("a", { archiveId: "net", recordMode: "motion" })], { archiveId: null }).to).toEqual({
    a: { archiveId: null, recordMode: "none" },
  });
  expect(plan([unit("a")], { recordMode: "motion" }).skips).toEqual(["a:noArchive"]);
  const sched = { recordMode: "motion", recordScheduleId: "x" };
  expect(plan([unit("a", { archiveId: "net" })], sched).to).toEqual({ a: { recordMode: "motion" } });
});

test("папки: только своего домена, вместе с прежними", () => {
  const folders = (addTo: string) =>
    planOf([unit("a", {}, { folders: ["x"] })], { ...NO_CHANGE, addTo }, world).targets[0]?.item.patch?.folders;
  expect(folders("y")).toEqual(["x", "y"]);
  expect(folders("far")).toBeUndefined();
});

test("имя по шаблону; чего у объекта нет, того нет и в имени", () => {
  const full = unit("a", { vendor: "Axis", model: "P32", ip: "10.0.0.1" });
  expect(nameBy("vendor-model-ip", full, "Камера")).toBe("Axis P32 (10.0.0.1)");
  expect(nameBy("type-ip", unit("a"), "Камера")).toBe("Камера");
  expect(nameBy("model-ip", unit("a", { ip: "1.1.1.1" }), "Камера")).toBe("1.1.1.1");
});

test("«Только по правилу»: камера без хранилища названа, а у выборки без хранилищ менять нечего", () => {
  const stored = unit("a", { archiveId: "net", recordMode: "always" });
  expect(plan([stored, unit("c")], { recordMode: "none" })).toEqual({
    to: { a: { recordMode: "none" } },
    skips: ["c:noArchive"],
  });
  expect(plan([unit("a"), unit("c")], { recordMode: "none" })).toEqual({ to: {}, skips: [] });
});
