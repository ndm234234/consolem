import { expect, test } from "vitest";
import { runWhy } from "./runWhy";

const on = { saved: true, edited: true, pending: false, broken: false, dirty: false };

test("включённое правило без правок запускают", () => {
  expect(runWhy(on)).toBeNull();
});
test("выключено — включить; включили в черновике — применить", () => {
  const off = { ...on, saved: false, edited: false };
  expect(runWhy(off)).toBe("rules.runWhy.off");
  expect(runWhy({ ...off, dirty: true })).toBe("rules.runWhy.off");
  expect(runWhy({ ...off, edited: true, dirty: true })).toBe("rules.runWhy.dirty");
});
test("удаление важнее ошибки, ошибка важнее правок", () => {
  expect(runWhy({ ...on, broken: true, dirty: true })).toBe("rules.runWhy.broken");
  expect(runWhy({ ...on, pending: true, broken: true })).toBe("rules.runWhy.pending");
});
