import { describe, expect, it } from "vitest";
import type { Rule, UnitKind } from "../../core/api/gen/contract.schemas";
import { detRuleLists, isDetRule, isEmptied, nextRule, ownRuleOf, savedModel, type NewDetRule } from "./detRule";

const CAM = "cam-1";
const DET = "det-1";
const at = (uid: string) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
const fromEvent = { include: [], exclude: [], gone: [], fromEvent: true };
const rule = (id: string, over: Partial<Rule>): Rule =>
  ({
    id,
    name: id,
    enabled: true,
    start: "event",
    order: 0,
    version: "v1",
    triggers: [{ source: "unit", kinds: ["camera"], event: "motion", target: at(CAM), match: {} }],
    conditions: [],
    steps: [],
    ...over,
  }) as unknown as Rule;
const own = rule("own", {
  triggers: [{ source: "unit", kinds: ["camera"], event: "motion", target: at(CAM), match: { detector: DET } }],
  conditions: [{ kind: "armed", target: at(CAM), value: true }],
  steps: [
    { type: "unitAction", action: "record", target: fromEvent, params: { duration: "event", afterSec: 0 } },
    { source: "ntf", action: "email", to: "a@b" },
  ],
});
const made: NewDetRule = {
  name: "Д (К) → запись",
  owner: "root",
  detector: DET,
  camera: CAM,
  cameraKind: "camera",
  event: { event: "motion", match: {} },
  withDuration: true,
};

describe("правило детектора", () => {
  it("признак: одно событие с match.detector", () => {
    expect(isDetRule(own)).toBe(true);
    expect(isDetRule(rule("kind", {}))).toBe(false);
    expect(ownRuleOf([rule("kind", {}), own], DET)?.id).toBe("own");
  });

  it("модель блока по правилу сервера", () => {
    expect(savedModel(own, CAM, true)).toEqual({
      rec: true,
      len: "event",
      archive: "",
      alarm: false,
      schedule: "",
      armed: true,
      on: true,
    });
    expect(savedModel(null, CAM, false).len).toBe("10");
  });

  it("новое правило: событие с детектором, запись, условие «на охране»", () => {
    const m = { ...savedModel(null, CAM, true), rec: true, armed: true };
    const r = nextRule(null, m, made);
    expect(r.triggers[0]?.match).toEqual({ detector: DET });
    expect(r.steps.map((s) => ("action" in s ? s.action : ""))).toEqual(["record"]);
    expect(r.conditions).toEqual([{ kind: "armed", target: at(CAM), value: true }]);
  });

  it("правка не теряет чужой шаг, тревога — сразу за записью", () => {
    const m = { ...savedModel(own, CAM, true), alarm: true, armed: false, len: "30" };
    const r = nextRule(own, m, made);
    expect(r.steps.map((s) => ("action" in s ? s.action : ""))).toEqual(["record", "alarm", "email"]);
    expect(r.conditions).toEqual([]);
    expect((r.steps[0] as { params: Record<string, unknown> }).params).toEqual({ duration: "min", minutes: 30 });
  });

  it("без записи и тревоги правило с чужим шагом не пустое", () => {
    const m = { ...savedModel(own, CAM, true), rec: false };
    expect(isEmptied(own, CAM, m)).toBe(false);
    const bare = { ...own, steps: own.steps.slice(0, 1) };
    expect(isEmptied(bare, CAM, m)).toBe(true);
  });

  it("списки вкладки: своё, по виду, правила камеры", () => {
    const camKind = { kind: "camera", implements: ["vms.camera/1"], events: [{ id: "motion" }] } as unknown as UnitKind;
    const kindRule = rule("kind", {});
    const camRule = rule("cam", {
      triggers: [{ source: "unit", kinds: ["camera"], event: "device.lost", target: at(CAM), match: {} }],
    });
    const lists = detRuleLists(
      [own, kindRule, camRule],
      { uid: DET, kind: undefined, places: new Set([DET]) },
      { uid: CAM, kind: camKind, places: new Set([CAM]) },
      [{ event: "motion", match: {} }],
    );
    expect(lists.own?.id).toBe("own");
    expect(lists.det).toEqual([{ rule: kindRule, tag: "kind" }]);
    expect(lists.cam.map((r) => r.id)).toEqual(["cam"]);
  });

  it("команда камере — правило камеры, команда детектору — правило с детектором", () => {
    const off = [{ id: "disable" }];
    const detKind = { kind: "det", actions: off } as unknown as UnitKind;
    const camKind = { kind: "camera", implements: ["vms.camera/1"], actions: off } as unknown as UnitKind;
    const turnOff = (id: string, uid: string) =>
      rule(id, { triggers: [], steps: [{ type: "unitAction", action: "disable", target: at(uid), params: {} }] });
    const lists = detRuleLists(
      [turnOff("toCam", CAM), turnOff("toFolder", "folder"), turnOff("toDet", DET)],
      { uid: DET, kind: detKind, places: new Set([DET, CAM, "folder"]) },
      { uid: CAM, kind: camKind, places: new Set([CAM, "folder"]) },
      [{ event: "motion", match: {} }],
    );
    expect(lists.det.map((x) => [x.rule.id, x.tag])).toEqual([["toDet", "det"]]);
    expect(lists.cam.map((r) => r.id)).toEqual(["toCam", "toFolder"]);
  });
});
