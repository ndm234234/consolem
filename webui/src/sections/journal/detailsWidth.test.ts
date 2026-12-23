import { beforeEach, expect, test, vi } from "vitest";
import { DETAILS, detailsWidth } from "./detailsWidth";

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
  });
});

test("ширина подробностей: помнит, испорченную и слишком узкую не берёт", () => {
  expect(detailsWidth.read()).toBe(DETAILS.usual);
  detailsWidth.save(520);
  expect(detailsWidth.read()).toBe(520);
  for (const bad of ["100", "шире", ""]) {
    for (const key of stored.keys()) stored.set(key, bad);
    expect(detailsWidth.read()).toBe(DETAILS.usual);
  }
});

test("браузер не даёт хранилище: обычная ширина, ошибки нет", () => {
  vi.stubGlobal("localStorage", undefined);
  detailsWidth.save(520);
  expect(detailsWidth.read()).toBe(DETAILS.usual);
});
