import { expect, test } from "vitest";
import { familyOf, fineFields, rivals, type Settings } from "./family";
import { rectCorner } from "../frame/areas";
import type { Point } from "../frame/geometry";
import { wayOf } from "./direction";
import { areasOf, box, zonesOf, type Area } from "./zones";

const rect = { shape: "rect", name: "Вход", points: [[0.5, 0.5], [0.1, 0.1]] }; // prettier-ignore
const ex = { type: "ex", name: "Окно", points: box(0, 0, 0.2, 0.2) };

test("области читаются из zone и extraZones; без правки записываются теми же", () => {
  const values = { zone: rect, extraZones: [ex] };
  const areas = areasOf(values);
  expect(areas.map((a) => a.type)).toEqual(["in", "ex"]);
  expect(areas[0]?.points).toEqual(box(0.1, 0.1, 0.5, 0.5));
  expect(zonesOf(areas, values)).toEqual(values);
});

test("сдвинутый прямоугольник — многоугольник с тем же именем", () => {
  const [area] = areasOf({ zone: rect });
  if (!area) throw new Error();
  const moved = box(0.2, 0.2, 0.6, 0.6);
  expect(zonesOf([{ ...area, points: moved }], { zone: rect }).zone).toEqual({
    name: "Вход",
    shape: "polygon",
    points: moved,
  });
});

test("первая зона встаёт в zone, где бы ни стояла", () => {
  const extraZones = [ex, { type: "in", points: box(0.5, 0.5, 1, 1) }];
  const areas = areasOf({ extraZones });
  expect(areas.map((a) => a.type)).toEqual(["in", "ex"]);
  expect(zonesOf(areas, { extraZones })).toMatchObject({ zone: { shape: "polygon" }, extraZones: [ex] });
});

test("линию детектора области не трогают", () => {
  const line = { shape: "line", points: [[0, 0], [1, 1]] }; // prettier-ignore
  const values = { zone: line, extraZones: [ex] };
  expect(zonesOf([], values)).toEqual({ zone: line, extraZones: undefined });
});

test("семейство и несовместимые виды", () => {
  expect(familyOf({ detectorKind: "other", analyticsKind: "faceVA" })).toBe("face");
  expect(familyOf({ detectorKind: "motion", analyticsKind: "faceVA" })).toBe("motion");
  expect(familyOf({ detectorKind: "privacy" })).toBe("other");
  expect(rivals({ faceTV: ["faceVA", "faceVL"], faceVA: ["faceVL"] }, "faceVA").toSorted()).toEqual([
    "faceTV",
    "faceVL",
  ]);
});

test("поле тонкой настройки прячется вместе с тем, от чего зависит", () => {
  const names = (values: Record<string, unknown>) =>
    fineFields({ family: "tracker", values, builtin: false, has: () => true, streams: [] } as unknown as Settings).map(
      (f) => f.name,
    );
  expect(names({ longTimeUnattended: true })).toContain("longTimeIdleSec");
  expect(names({ longTimeUnattended: true, detectUnattendedObjects: false })).not.toContain("longTimeIdleSec");
  expect(names({})).toContain("abandonedSensitivity");
  expect(names({ autoSensitivity: true })).not.toContain("abandonedSensitivity");
});

test("режим «прямоугольники»: угол тянут — прямоугольник остаётся прямоугольником и уходит двумя углами", () => {
  const mode = { rect: "only" } as const;
  const values = { zone: { shape: "rect", points: [[0.15, 0.25], [0.85, 0.9]] } }; // prettier-ignore
  const [area] = areasOf(values, mode);
  expect(area?.rect).toBe(true);
  if (!area) return;
  expect(zonesOf([area], values, mode)).toEqual(values);
  const moved = rectCorner(area.points, 0, [0.2, 0.25]);
  expect(moved).toEqual(box(0.2, 0.25, 0.85, 0.9));
  expect(zonesOf([{ ...area, points: moved }], values, mode).zone).toEqual({ shape: "rect", points: [[0.2, 0.25], [0.85, 0.9]] }); // prettier-ignore
  // Угол за противоположный — сторона не меньше 1 % кадра
  expect(rectCorner(area.points, 0, [0.85, 0.9])[0]).toEqual([0.86, 0.91]);
});

test("нейроклассификатор: области в extraZones называют фигуру", () => {
  const mode = { rect: "pick" } as const;
  const poly: Point[] = [[0.5, 0.5], [0.7, 0.5], [0.6, 0.8]]; // prettier-ignore
  const areas: Area[] = [
    { type: "in", points: box(0.1, 0.1, 0.3, 0.3), raw: {}, rect: true },
    { type: "in", points: poly, raw: {} },
  ];
  const { zone, extraZones } = zonesOf(areas, {}, mode);
  expect(zone).toEqual({ shape: "rect", points: [[0.1, 0.1], [0.3, 0.3]] }); // prettier-ignore
  expect(extraZones).toEqual([{ type: "in", shape: "polygon", points: poly }]);
});

test("запрещённое направление: линия в zone, область — в extraZones", () => {
  const mode = { line: true } as const;
  const line = { shape: "line", points: [[0.3, 0.5], [0.7, 0.5]] }; // prettier-ignore
  const area: Area = { type: "in", points: box(0.1, 0.1, 0.3, 0.3), raw: {} };
  expect(zonesOf([area], { zone: line }, mode)).toEqual({
    zone: line,
    extraZones: [{ type: "in", points: area.points }],
  });
  // Область из мастера в zone — показана областью, пока своей нет
  expect(areasOf({ zone: { shape: "polygon", points: area.points } }, mode)).toHaveLength(1);
  expect(areasOf({ zone: line }, mode)).toHaveLength(0);
});

test("направление словами по линии на кадре", () => {
  const line: Point[] = [[0.3, 0.5], [0.7, 0.5]]; // prettier-ignore
  expect(wayOf(line, "ab")).toBe("tb");
  expect(wayOf(line, "ba")).toBe("bt");
  expect(wayOf(line, "both")).toBeNull();
  expect(wayOf([[0.5, 0.2], [0.5, 0.8]], "ab")).toBe("rl"); // prettier-ignore
  expect(wayOf(null, "ab")).toBeNull();
});
