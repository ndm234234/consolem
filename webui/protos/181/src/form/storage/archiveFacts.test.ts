import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { factsOf } from "./archiveFacts";

const unit = (
  uid: string,
  parentId: string | null,
  properties: Record<string, unknown>,
  usedPercent?: number,
  observed: Record<string, unknown> = {},
): Unit => ({
  uid,
  kind: "volume",
  name: uid,
  parentId,
  version: "1",
  properties,
  status: {
    link: "online",
    observed: { ...(usedPercent === undefined ? {} : { usedPercent }), ...observed },
  },
});
const archive = unit("A", null, {});
const GB = 1024 ** 3;

test("занято — по объёму томов, выключенный том не считается", () => {
  const volumes = [
    unit("1", "A", { sizeBytes: 300 }, 50),
    unit("2", "A", { sizeBytes: 100 }, 10),
    unit("3", "A", { sizeBytes: 900, enabled: false }, 100),
    unit("4", "B", { sizeBytes: 900 }, 100),
  ];
  expect(factsOf(archive, volumes)).toMatchObject({
    volumes: 3,
    sizeBytes: 400,
    used: 40,
    noWrite: false,
    state: "ok",
  });
});

test("сервер не сообщает, сколько занято", () => {
  const none = factsOf(archive, [unit("1", "A", { sizeBytes: 300 })]);
  expect(none.used).toBeNull();
  expect(none.usedBytes).toBeNull();
  expect(factsOf(archive, []).used).toBe(0);
  expect(factsOf(archive, []).usedBytes).toBeNull();
});

test("занято в байтах: от тома; нет байт — из процента, с пометкой «около»", () => {
  const exact = factsOf(archive, [
    unit("1", "A", { sizeBytes: 10 * GB }, 61, { usedBytes: 6 * GB }),
    unit("2", "A", { sizeBytes: 10 * GB }, 20, { usedBytes: 2 * GB }),
  ]);
  expect(exact).toMatchObject({ usedBytes: 8 * GB, approx: false, used: 40 });
  const guess = factsOf(archive, [unit("1", "A", { sizeBytes: 10 * GB }, 50)]);
  expect(guess).toMatchObject({ usedBytes: 5 * GB, approx: true, used: 50 });
  // Хоть один том считали из процента — вся сумма «около»
  const mixed = factsOf(archive, [
    unit("1", "A", { sizeBytes: 10 * GB }, 60, { usedBytes: 6 * GB }),
    unit("2", "A", { sizeBytes: 10 * GB }, 10),
  ]);
  expect(mixed).toMatchObject({ usedBytes: 7 * GB, approx: true });
  // Один том молчит — сумма не по всем: тоже «около»
  const silent = unit("2", "A", { sizeBytes: 10 * GB });
  const partly = factsOf(archive, [unit("1", "A", { sizeBytes: 10 * GB }, 60, { usedBytes: 6 * GB }), silent]);
  expect(partly).toMatchObject({ usedBytes: 6 * GB, approx: true });
  // Выключенный том в сумму не входит
  expect(factsOf(archive, [unit("1", "A", { sizeBytes: GB, enabled: false }, 50)]).usedBytes).toBeNull();
});

test("защищено от перезаписи: сумма по томам; ни один том не сообщает — null", () => {
  const sum = factsOf(archive, [
    unit("1", "A", { sizeBytes: 10 }, 50, { protectedBytes: 300 }),
    unit("2", "A", { sizeBytes: 10 }, 50),
    unit("3", "A", { sizeBytes: 10 }, 50, { protectedBytes: 20 }),
  ]);
  expect(sum.protectedBytes).toBe(320);
  expect(factsOf(archive, [unit("1", "A", { sizeBytes: 10 }, 50)]).protectedBytes).toBeNull();
  expect(factsOf(archive, [unit("1", "A", { sizeBytes: 10 }, 50, { protectedBytes: 0 })]).protectedBytes).toBe(0);
});

test("писать некуда и состояние", () => {
  const locked = unit("1", "A", { sizeBytes: 1, writeStopped: true });
  const off = unit("2", "A", { sizeBytes: 1, enabled: false });
  expect(factsOf(archive, [locked, off]).noWrite).toBe(true);
  expect(factsOf(archive, [off]).noWrite).toBe(false);
  expect(factsOf(archive, [unit("1", "A", { state: "error" })]).state).toBe("error");
  expect(factsOf(unit("A", null, { admits: false }), []).state).toBe("closed");
  // Во временный архив резервного сервера пишет сам сервер
  expect(factsOf(unit("A", null, { admits: false }, undefined, { failover: true }), []).state).toBe("ok");
});

test("готов — есть включённый готовый том; если нет, видно, чего том ждёт", () => {
  const ready = unit("1", "A", { state: "ready" });
  const format = unit("2", "A", { state: "format" });
  const off = unit("3", "A", { state: "ready", enabled: false });
  expect(factsOf(archive, [ready, format])).toMatchObject({ ready: true, waiting: "format" });
  expect(factsOf(archive, [format])).toMatchObject({ ready: false, waiting: "format" });
  // Выключенный готовый том хранилище не готовит
  expect(factsOf(archive, [off])).toMatchObject({ ready: false, waiting: "off" });
  expect(factsOf(archive, [])).toMatchObject({ ready: false, waiting: null });
});

test("временный архив резервного сервера всегда готов", () => {
  const temp: Unit = { ...archive, status: { observed: { failover: true } } };
  expect(factsOf(temp, [unit("1", "A", { state: "format" })])).toMatchObject({ failover: true, ready: true });
  expect(factsOf(temp, [])).toMatchObject({ failover: true, ready: true });
  expect(factsOf(archive, []).failover).toBe(false);
});
