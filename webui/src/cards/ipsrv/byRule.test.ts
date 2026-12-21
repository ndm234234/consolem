import { expect, test } from "vitest";
import { archiveEdits, common, modeEdits, shownMode } from "./record";

test("регистратор: другое хранилище не включает запись камере «Только по правилу»", () => {
  expect(archiveEdits({ archiveId: "A", mode: "none" }, "B")).toEqual({ archiveId: "B" });
  expect(archiveEdits({ archiveId: "", mode: "none" }, "B")).toEqual({ archiveId: "B", recordMode: "always" });
});

test("регистратор: «Только по правилу» и «Нет» — разные режимы", () => {
  const byRule = { archiveId: "A", mode: "none", scheduleId: "" };
  const off = { archiveId: "", mode: "none", scheduleId: "" };
  expect(common([byRule, byRule].map(shownMode))).toBe("byRule");
  expect(common([byRule, off].map(shownMode))).toBeNull();
});

test("регистратор: «Только по правилу» даёт хранилище камере без хранилища", () => {
  const off = { archiveId: "", mode: "none", scheduleId: "" };
  expect(modeEdits(off, "none", "A", undefined, true)).toMatchObject({ archiveId: "A", recordMode: "none" });
  expect(modeEdits(off, "none", "A", undefined)).not.toHaveProperty("archiveId");
});
