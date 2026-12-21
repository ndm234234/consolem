import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { factsOf } from "./archiveFacts";

const unit = (
  uid: string,
  parentId: string | null,
  properties: Record<string, unknown>,
  usedPercent?: number,
): Unit => ({
  uid,
  kind: "volume",
  name: uid,
  parentId,
  version: "1",
  properties,
  status: { link: "online", observed: usedPercent === undefined ? {} : { usedPercent } },
});
const archive = unit("A", null, {});

test("занято — по объёму томов, выключенный том не считается", () => {
  const volumes = [
    unit("1", "A", { sizeBytes: 300 }, 50),
    unit("2", "A", { sizeBytes: 100 }, 10),
    unit("3", "A", { sizeBytes: 900, enabled: false }, 100),
    unit("4", "B", { sizeBytes: 900 }, 100),
  ];
  expect(factsOf(archive, volumes)).toEqual({ volumes: 3, sizeBytes: 400, used: 40, noWrite: false, state: "ok" });
});

test("сервер не сообщает, сколько занято", () => {
  expect(factsOf(archive, [unit("1", "A", { sizeBytes: 300 })]).used).toBeNull();
  expect(factsOf(archive, []).used).toBe(0);
});

test("писать некуда и состояние", () => {
  const locked = unit("1", "A", { sizeBytes: 1, writeStopped: true });
  const off = unit("2", "A", { sizeBytes: 1, enabled: false });
  expect(factsOf(archive, [locked, off]).noWrite).toBe(true);
  expect(factsOf(archive, [off]).noWrite).toBe(false);
  expect(factsOf(archive, [unit("1", "A", { state: "error" })]).state).toBe("error");
  expect(factsOf(unit("A", null, { admits: false }), []).state).toBe("closed");
});
