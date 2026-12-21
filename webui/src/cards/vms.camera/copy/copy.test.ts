import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { edgeOwners } from "../../../form/storage/useHasEdge";
import { changeOf, missedBy, recordGap, type Choice, type Group } from "./copy";

const unit = (uid: string, properties: Record<string, unknown>, more: Partial<Unit> = {}) =>
  ({ uid, kind: "camera", name: uid, parentId: null, domainId: "dom", version: "1", properties, ...more }) as Unit;

const source = unit(
  "src",
  { vendor: "A", model: "1", serverId: "s1", archiveId: "a1", recordMode: "motion", res: "x", fps: 25 },
  { folders: ["f1"] },
);
const archive = unit("a1", {}, { parentId: "s1" });
const choice = (groups: Group[], detectors: Unit[] = []): Choice => ({
  source,
  archive,
  groups: new Set(groups),
  detectors,
  hasEdge: () => false,
  knows: () => true,
});

test("в план идёт только то, что у камеры другое", () => {
  const to = unit("to", { vendor: "A", model: "1", serverId: "s1", archiveId: "a1", recordMode: "always", fps: 25 });
  const all = changeOf(choice(["archive", "record", "video", "enabled", "folders"]), to);
  expect(all.groups).toEqual(["record", "video", "folders"]);
  expect(all.items).toEqual([
    { uid: "to", patch: { properties: { recordMode: "motion", res: "x" }, folders: ["f1"] } },
  ]);
  expect(changeOf(choice(["enabled"]), to).items).toEqual([]);
});

test("другая модель, чужой сервер, нет хранилища", () => {
  const to = unit("to", { vendor: "A", model: "2", serverId: "s2" }, { domainId: "other" });
  expect(missedBy(choice(["archive", "record", "video", "folders", "enabled"]), to)).toEqual([
    "archive",
    "record",
    "video",
    "folders",
  ]);
  const network = { ...choice(["archive"]), archive: unit("a1", {}) };
  expect(changeOf(network, to).items).toEqual([
    { uid: "to", patch: { properties: { archiveId: "a1", recordMode: "always" } } },
  ]);
});

// Запись «Репликация»: со встроенного хранилища (from пустой) или из другого архива камеры
const replica = (from: Record<string, unknown>, groups: Group[] = ["record"]): Choice => ({
  ...choice(groups),
  source: unit("src", { serverId: "s1", archiveId: "a1", recordMode: "replica", ...from }),
  hasEdge: edgeOwners([unit("e1", {}, { parentId: "own" }), unit("e2", {}, { parentId: "nvr" })]),
});
const bound = { serverId: "s1", archiveId: "a1", recordMode: "always" };
const patchOf = (c: Choice, to: Unit) => changeOf(c, to).items[0]?.patch?.properties;

test("репликация: нужно встроенное хранилище — своё или регистратора", () => {
  for (const to of [unit("own", bound), unit("ch", bound, { parentId: "nvr" })]) {
    expect(missedBy(replica({}), to)).toEqual([]);
    // Прежний источник сервер хранит, но при другом режиме не показывает: снимаем его явно
    expect(patchOf(replica({}), to)).toEqual({ recordMode: "replica", replicaFrom: null, replicaOnDemand: false });
    expect(patchOf({ ...replica({}), knows: (_, name) => name !== "replicaOnDemand" }, to)).toEqual({
      recordMode: "replica",
      replicaFrom: null,
    });
  }
  const none = unit("none", bound);
  const both = replica({ enabled: false }, ["record", "enabled"]);
  expect(recordGap(both, none)).toBe("edge");
  // Остальное отмеченное камера получает
  expect(changeOf(both, none)).toMatchObject({ missed: ["record"], groups: ["enabled"] });
  expect(patchOf(both, none)).toEqual({ enabled: false });
  // Другому режиму встроенное хранилище не нужно
  expect(missedBy({ ...both, source }, none)).toEqual([]);
  expect(recordGap(both, unit("own", { serverId: "s1" }))).toBe("archive");
});

test("репликация из другого хранилища: источник копируется вместе с режимом", () => {
  const from = replica({ replicaFrom: "a2", replicaOnDemand: true });
  const extra = (x: Record<string, unknown>) => ({ ...bound, extraArchives: [{ archiveId: "a2", ...x }] });
  expect(patchOf(from, unit("to", extra({ recordMode: "always", stream: "sub" })))).toEqual({
    recordMode: "replica",
    replicaFrom: "a2",
    replicaOnDemand: true,
    stream: "sub",
  });
  expect(recordGap(from, unit("own", bound))).toBe("source");
  expect(recordGap(from, unit("self", { ...bound, archiveId: "a2" }))).toBe("source");
  // Круг: то хранилище само забирает записи у основного
  expect(recordGap(from, unit("ring", extra({ recordMode: "replica", replicaFrom: "a1" })))).toBe("source");
  // Режим тот же, но записи камера забирает из другого места
  const other = { ...bound, recordMode: "replica", replicaFrom: "a2", replicaOnDemand: true, stream: "sub" };
  expect(patchOf(replica({}), unit("own", other))).toEqual({
    replicaFrom: null,
    replicaOnDemand: false,
    stream: "main",
  });
});

test("репликация: поток основного хранилища меняется вместе с теми, кто забирает у него записи", () => {
  const row = { archiveId: "a2", recordMode: "replica", replicaFrom: "a1", stream: "sub" };
  const to = unit("own", { ...bound, stream: "sub", extraArchives: [row] });
  expect(patchOf(replica({}), to)).toMatchObject({ stream: "main", extraArchives: [{ ...row, stream: "main" }] });
});

test("архив без записи: камера забирает записи из него — привязать к нему нельзя", () => {
  const own = { ...bound, recordMode: "replica", replicaFrom: "a2" };
  const to = unit("to", { ...own, extraArchives: [{ archiveId: "a2", recordMode: "always" }] });
  const a2 = { archive: unit("a2", {}, { parentId: "s1" }) };
  const both = { ...replica({ archiveId: "a2" }, ["archive", "record"]), ...a2 };
  expect(changeOf(both, to)).toMatchObject({ missed: ["archive", "record"], items: [] });
  // Вместе с новым источником — можно
  expect(patchOf({ ...both, hasEdge: () => true }, to)).toMatchObject({ archiveId: "a2", replicaFrom: null });
});

test("«Только по правилу» камере без хранилища не копируют", () => {
  const from = { ...replica({}), source: unit("from", { ...bound, recordMode: "none" }) };
  expect(recordGap(from, unit("own", { serverId: "s1" }))).toBe("archive");
  expect(recordGap(from, unit("to", bound))).toBeUndefined();
});
