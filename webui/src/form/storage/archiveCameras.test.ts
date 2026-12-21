import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { bindingOf, lineOf } from "./archiveCameras";
import { modeWord, rowsOf } from "./recording";

const cam = (name: string, properties: Record<string, unknown>): Unit => ({
  uid: name,
  kind: "camera",
  name,
  parentId: null,
  version: "1",
  properties,
});
const line = (name: string, p: Record<string, unknown>) => lineOf(cam(name, p), p, ["A"]);

const bound = (p: Record<string, unknown>) => bindingOf(rowsOf(p, cam("1", p)), ["A"]);

test("куда привязана камера", () => {
  expect(bound({ archiveId: "A", recordMode: "always" })).toBe("here");
  expect(bound({ archiveId: "B", recordMode: "always" })).toBe("other");
  expect(bound({ recordMode: "none" })).toBe("free");
});

test("«Только по правилу» — камера привязана к хранилищу", () => {
  expect(bound({ archiveId: "A", recordMode: "none" })).toBe("here");
  expect(bound({ archiveId: "B", recordMode: "none" })).toBe("other");
});

test("дополнительное хранилище — тоже строка камеры", () => {
  const p = { archiveId: "B", recordMode: "always", extraArchives: [{ archiveId: "A", recordMode: "backup" }] };
  expect(bound(p)).toBe("here");
  expect(line("4", p)).toMatchObject({ archiveId: "A", row: { recordMode: "backup" } });
});

test("режим словами зависит от хранилища", () => {
  expect(modeWord("none", true)).toBe("scam.byRule");
  expect(modeWord("none", false)).toBe("rec.mode.none");
  expect(modeWord("always", true)).toBe("rec.mode.always");
});
