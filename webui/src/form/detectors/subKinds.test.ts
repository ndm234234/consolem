import { describe, expect, it } from "vitest";
import { stemHit, subHostOf, subKindsOf } from "./subKinds";

const ALL = ["line", "stripe", "enter", "exit", "dwell", "stop", "abandoned", "a2a", "multi", "mask"];

describe("виды поддетекторов детектора", () => {
  it("родитель по правилу сервера", () => {
    expect(subHostOf({ detectorKind: "motion" })).toBe("motion");
    expect(subHostOf({ detectorKind: "other", analyticsKind: "faceVA" })).toBe("face");
    expect(subHostOf({ detectorKind: "other", analyticsKind: "fight" })).toBeNull();
    expect(subHostOf({ detectorKind: "crowd" })).toBeNull();
  });
  it("лица и контроль оператора — линия, вход, пребывание; оставленный предмет — только у трекера", () => {
    expect(subKindsOf({ detectorKind: "other", analyticsKind: "operatorControl" }, ALL)).toEqual([
      "line",
      "enter",
      "dwell",
    ]);
    expect(subKindsOf({ detectorKind: "other", analyticsKind: "pose" }, ALL)).not.toContain("abandoned");
    expect(subKindsOf({ detectorKind: "other", analyticsKind: "tracker" }, ALL)).toContain("abandoned");
    expect(subKindsOf({ detectorKind: "other", analyticsKind: "fight" }, ALL)).toEqual([]);
  });
  it("поиск по началу слов", () => {
    expect(stemHit("перех", "Переход из области в область")).toBe(true);
    expect(stemHit("переход между", "Переход из области в область Переход между областями")).toBe(true);
    expect(stemHit("трек", "Оставленный предмет")).toBe(false);
    expect(stemHit("", "Оставленный предмет")).toBe(false);
  });
});
