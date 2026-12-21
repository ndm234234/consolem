import { expect, test } from "vitest";
import { PALETTE, colorOf, freeColor, paletteName } from "./colors";

test("в палитре восемь цветов, у каждого есть название", () => {
  expect(PALETTE).toHaveLength(8);
  expect(new Set(PALETTE).size).toBe(8);
  for (const c of PALETTE) expect(paletteName(c)).not.toBeNull();
  expect(paletteName("#123456")).toBeNull();
});

test("цвет сводится к одному виду; не цвет — null", () => {
  expect(colorOf("#4c8dff")).toBe("#4C8DFF");
  expect(colorOf("#4C8DFF")).toBe("#4C8DFF");
  expect(colorOf(null)).toBeNull();
  expect(colorOf(undefined)).toBeNull();
  expect(colorOf("red")).toBeNull();
  expect(colorOf("#FFF")).toBeNull();
  expect(colorOf(5)).toBeNull();
});

test("новое хранилище получает первый свободный цвет", () => {
  expect(freeColor([])).toBe(PALETTE[0]);
  expect(freeColor([PALETTE[0]])).toBe(PALETTE[1]);
  // Свободное место в середине занимает первый же пропуск; регистр и пустые значения не мешают
  expect(freeColor([PALETTE[0].toLowerCase(), null, undefined, PALETTE[2]])).toBe(PALETTE[1]);
  // Чужой цвет вне палитры палитру не занимает
  expect(freeColor(["#123456"])).toBe(PALETTE[0]);
});

test("заняты все цвета — первый", () => {
  expect(freeColor(PALETTE)).toBe(PALETTE[0]);
});
