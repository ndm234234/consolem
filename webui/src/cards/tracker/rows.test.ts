import { describe, expect, it } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { keptSources, recognizes, sourceRows } from "./rows";

const unit = (uid: string, name: string, properties: Record<string, unknown> = {}, parentId: string | null = null) =>
  ({ uid, kind: "x", name, parentId, domainId: null, version: "1", properties }) as Unit;

const map = unit("m1", "План", {
  cameras: [
    { camera: "c1", calibrated: true },
    { camera: "c2", calibrated: false },
  ],
});
const empty = unit("m2", "Парковка", { cameras: [] });
const cams = [unit("c1", "Вход"), unit("c2", "Склад"), unit("c3", "Двор")];
const dets = [
  unit("d1", "Нейро", { analyticsKind: "neural", similarSearch: true }, "c1"),
  unit("d2", "Лица", { analyticsKind: "faceVA" }, "c2"),
  unit("d3", "Трекер", { analyticsKind: "tracker" }, "c1"),
  unit("d4", "Лица 2", { analyticsKind: "faceTV", biometricData: false }, "c3"),
];
const known = {
  camera: (id: string) => cams.find((c) => c.uid === id) ?? null,
  detectorsOf: (id: string) => dets.filter((d) => d.parentId === id),
  detector: (id: string) => dets.find((d) => d.uid === id) ?? null,
};

describe("источники трекера", () => {
  it("распознавание: «Поиск похожих» у нейротрекера, биометрия у лиц (нет поля — да)", () => {
    expect(dets.map((d) => recognizes(d.properties))).toEqual([true, true, false, false]);
  });
  it("строки по картам, внизу — источники вне правил", () => {
    const rows = sourceRows([empty, map], ["d1", "d2", "d3", "d4", "gone"], known);
    expect(rows.map((r) => [r.detector, r.state])).toEqual([
      [null, "noCamera"],
      ["Нейро", "ok"],
      ["Лица", "noCalibration"],
      ["Трекер", "noRecog"],
      ["Лица 2", "offMap"],
      [null, "gone"],
    ]);
  });
  it("снятая карта убирает источники её камер, неизвестные остаются", () => {
    const cameraOf = (d: string) => dets.find((x) => x.uid === d)?.parentId ?? undefined;
    expect(keptSources(["d1", "d4", "x"], [map], cameraOf)).toEqual(["d1", "x"]);
  });
});
