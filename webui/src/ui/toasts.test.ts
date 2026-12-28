import { expect, test } from "vitest";
import { showMs } from "./toasts";

test("уведомление видно столько, сколько его читают", () => {
  expect(showMs("Скопировано")).toBe(2000);
  expect(showMs("х".repeat(100))).toBe(7000);
  expect(showMs("х".repeat(1000))).toBe(10_000);
});
