import { expect, test } from "vitest";
import { changes, initialTemplate, isBox, moved, withBox } from "./model";

const start = initialTemplate(undefined);
const box = { left: 10, top: 10, right: 30, bottom: 20 };

test("блок не выходит за лист", () => {
  expect(moved(box, null, -50, 5)).toEqual({ left: 0, top: 15, right: 20, bottom: 25 });
  expect(moved(box, "se", 200, 1)).toEqual({ ...box, right: 100, bottom: 21 });
  expect(moved(box, "nw", 100, 100)).toEqual({ ...box, left: 28, top: 18 });
});

test("план называет только изменённое", () => {
  const next = { ...withBox(withBox(start, "time", box), "watermark", box), color: "#ff0000" };
  expect(changes(start, next)).toEqual(["color", "watermarkArea", "time"]);
});

test("умолчания — из схемы; границы по порядку", () => {
  expect(initialTemplate({ properties: { fontSize: { default: 12 } } }).fontSize).toBe(12);
  expect(isBox(box)).toBe(true);
  expect(isBox({ ...box, left: 30 })).toBe(false);
});
