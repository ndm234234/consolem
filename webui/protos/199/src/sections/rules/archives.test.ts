import { describe, expect, test } from "vitest";
import type { RuleTarget, RuleTrigger } from "../../core/api/gen/contract.schemas";
import { namedUnits, sharedArchives } from "./archives";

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
