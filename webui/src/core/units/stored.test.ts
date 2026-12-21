import { expect, test } from "vitest";
import { isStored } from "./stored";

test("хранилище у камеры: основное или своя строка; режим не важен, строка сервера не считается", () => {
  const stored = (properties: Record<string, unknown>) => isStored({ properties });
  expect(stored({ archiveId: "A", recordMode: "none" })).toBe(true);
  expect(stored({ archiveId: null, extraArchives: [{ archiveId: "B", recordMode: "none" }] })).toBe(true);
  expect(stored({ archiveId: null, extraArchives: [{ archiveId: "B", readOnly: true }] })).toBe(false);
  expect(stored({ archiveId: null, extraArchives: null })).toBe(false);
  expect(stored({})).toBe(false);
});
