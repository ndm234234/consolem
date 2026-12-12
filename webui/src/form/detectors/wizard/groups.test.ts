import { describe, expect, it } from "vitest";
import type { DetectorOption } from "../family";
import { stemHit } from "../subKinds";
import { firesOther, groupOf, isAlarm, orderOf } from "./groups";
import type { Choice } from "./plan";

const server = (key: string): Choice => ({
  key,
  name: key,
  values: key.startsWith("a:")
    ? { detectorKind: "other", analyticsKind: key.slice(2) }
    : { detectorKind: key.slice(2) },
  option: null,
  cameras: 0,
  models: [],
});
const builtin = (name: string, kind: string, profileM = false): Choice => {
  const option: DetectorOption = {
    template: name,
    name,
    kind,
    sensitivityMin: null,
    sensitivityMax: null,
    conflicts: [],
    serverConflicts: [],
    profileM,
    ruleSchema: null,
  };
  return {
    key: `t:${name}`,
    name,
    values: { detectorKind: kind, builtin: true, template: name },
    option,
    cameras: 1,
    models: [],
  };
};

describe("группы видов", () => {
  it("вид — в группе по задаче, встроенный — в «Встроенные в камеру», правило Profile M — в своей", () => {
    expect(groupOf(server("a:wrongDirection"))).toBe("move");
    expect(groupOf(server("s:privacy"))).toBe("cam");
    expect(groupOf(server("a:somethingNew"))).toBe("other");
    expect(groupOf(builtin("Движение на камере", "motion"))).toBe("onCam");
    expect(groupOf(builtin("Rule: CellMotionDetector", "motion", true))).toBe("pm");
  });
  it("в группе частые виды первыми", () => {
    expect(orderOf(server("s:motion"))).toBeLessThan(orderOf(server("a:stoppedObject")));
  });
  it("поиск по основе слова", () => {
    expect(stemHit("встречное", "wrong direction встречный")).toBe(true);
    expect(stemHit("драка", "fight потасовка")).toBe(false);
  });
  it("тревожный вид: по таблице, встроенный — по виду шаблона или имени", () => {
    expect(isAlarm(server("a:fight"))).toBe(true);
    expect(isAlarm(server("s:motion"))).toBe(false);
    expect(isAlarm(builtin("Вскрытие корпуса", "other"))).toBe(true);
    expect(isAlarm(builtin("Толпа на камере", "crowd"))).toBe(true);
    expect(isAlarm(builtin("Движение на камере", "motion"))).toBe(false);
  });
  it("событие other — у запрещённого направления и остановившегося объекта", () => {
    expect(firesOther(server("a:wrongDirection"))).toBe(true);
    expect(firesOther(server("a:fight"))).toBe(false);
  });
});
