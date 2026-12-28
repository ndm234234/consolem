import { describe, expect, test } from "vitest";
import type { RuleTarget, RuleTrigger } from "../../core/api/gen/contract.schemas";
import { camerasOf, keepArchive, namedUnits, sharedArchives, sharedTours } from "./archives";

const target = (uids: string[], fromEvent = false, area?: string): RuleTarget => ({
  include: uids.map((uid) => (area ? { uid, area } : { uid })),
  exclude: [],
  gone: [],
  fromEvent,
});
const on = (x: RuleTarget) => ({ source: "unit", event: "det.motion", target: x }) as unknown as RuleTrigger;

describe("архивы для «Проверить архив»", () => {
  test("камера из события — та, что названа в событии", () => {
    expect(namedUnits(target([], true), { triggers: [on(target(["b"])), on(target(["a"]))] })).toEqual(["a", "b"]);
    expect(namedUnits(target(["c"]), { triggers: [on(target(["b"]))] })).toEqual(["c"]);
  });
  test("область, событие от любого объекта, запуск без события — камеры неизвестны", () => {
    expect(namedUnits(target([], true), { triggers: [on(target(["s"], false, "server"))] })).toEqual([]);
    expect(namedUnits(target([], true), { triggers: [on(target(["a"])), on(target([]))] })).toEqual([]);
    expect(namedUnits(target([], true), { triggers: [] })).toEqual([]);
  });
  test("у нескольких камер — только общие архивы", () => {
    const a = { archiveId: "1", extraArchives: [{ archiveId: "2" }, { archiveId: "3" }] };
    expect(sharedArchives([a])).toEqual(["1", "2", "3"]);
    expect(sharedArchives([a, { archiveId: "3" }])).toEqual(["3"]);
    expect(sharedArchives([a, {}])).toEqual([]);
    expect(sharedArchives([])).toEqual([]);
  });
});

describe("архив при смене камеры", () => {
  const values = { minutes: 5, archive: "2" };
  test("камера в него пишет или камеры заранее не известны — остаётся", () => {
    expect(keepArchive(values, "archive", ["1", "2"])).toEqual({ values, lost: "" });
    expect(keepArchive(values, "archive", null)).toEqual({ values, lost: "" });
    expect(keepArchive({ minutes: 5 }, "archive", [])).toEqual({ values: { minutes: 5 }, lost: "" });
  });
  test("камера в него не пишет — поле пустое, а снятый архив назван", () => {
    expect(keepArchive(values, "archive", ["1"])).toEqual({ values: { minutes: 5 }, lost: "2" });
    expect(keepArchive(values, "archive", [])).toEqual({ values: { minutes: 5 }, lost: "2" });
  });
});

describe("камеры шага", () => {
  const units = new Map([
    ["c", { kind: "camera", properties: { archiveId: "1" } }],
    ["s", { kind: "sensor", properties: {} }],
    ["n", { kind: "camera" }],
  ]);
  const read = (uids: string[], strict = false) =>
    camerasOf(
      uids,
      (uid) => units.get(uid),
      (kind) => kind === "camera",
      strict,
    );
  test("объект не прочитан или камер нет — камеры не известны", () => {
    expect(read([])).toBeNull();
    expect(read(["c", "n"])).toBeNull();
    expect(read(["c", "x"])).toBeNull();
    expect(read(["s"])).toBeNull();
  });
  test("датчик рядом с камерой: шагу он не помеха, а у вложения камера датчика не известна", () => {
    expect(read(["c", "s"])).toEqual([{ archiveId: "1" }]);
    expect(read(["c", "s"], true)).toBeNull();
  });
});

test("обходы нескольких камер — общие по коду, разные имена стоят рядом", () => {
  const a = {
    tours: [
      { id: "t1", name: "Вход" },
      { id: "t2", name: "Двор" },
    ],
  };
  expect(sharedTours([a]).map((x) => x.id)).toEqual(["t1", "t2"]);
  expect(sharedTours([a, { tours: [{ id: "t1", name: "Ворота" }] }])).toEqual([{ id: "t1", name: "Вход / Ворота" }]);
  expect(sharedTours([a, { tours: [{ id: "t1", name: "Вход" }] }])).toEqual([{ id: "t1", name: "Вход" }]);
  expect(sharedTours([{ tours: [{ id: "t3" }] }])).toEqual([{ id: "t3", name: "t3" }]);
  expect(sharedTours([a, {}])).toEqual([]);
  expect(sharedTours([])).toEqual([]);
});
