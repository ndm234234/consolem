import { afterEach, expect, test } from "vitest";
import type { Operation, OperationItem, Unit } from "../api/gen/contract.schemas";
import { countsOf } from "../api/problem";
import { settleKept, waitingOf, withWants } from "./kept";
import { dismiss, isDone, queue, runAfter, showJob, tally, type Job } from "./queue";

const KEPT = { state: "fail", code: "SERVER_OFFLINE", params: { targetId: "b", kept: "k1" } };
const items = [
  { index: 0, targetId: "a", state: "ok", code: null },
  { index: 1, targetId: "b", ...KEPT },
  { index: 2, targetId: "c", state: "fail", code: "SERVER_OFFLINE" },
] as unknown as OperationItem[];
const operation = { id: "o", state: "done", ok: 1, failed: 2, items } as Operation;
const unit = (uid: string, version: string, properties: object, secrets?: object) =>
  ({ uid, version, name: uid, properties, ...(secrets && { secrets }) }) as unknown as Unit;
const jobOf = (patch: object): Job => ({
  title: "T",
  operation,
  rows: withWants(
    ["a", "b", "c"].map((uid, item) => ({ uid, name: uid, step: "s", item })),
    ["a", "b", "c"].map((uid) => ({ uid, patch })),
    ["a", "b", "c"].map((uid) => ({ uid, version: "v1" })),
  ),
});
const now = () => tally(queue.getState().job ?? jobOf({}));
afterEach(dismiss);

test("смешанная операция: применено, принято и не удалось — три числа", () => {
  expect(countsOf(operation)).toMatchObject({ ok: 1, kept: 1, failed: 1, bad: { index: 2 } });
  const job = jobOf({ properties: { port: 81 } });
  expect(tally(job)).toMatchObject({ ok: 1, kept: 1, fail: 1 });
  expect(waitingOf(job)).toEqual(["b"]);
});

test("сервер применил принятое — отчёт говорит «применено», и возврат поля этого не меняет", () => {
  queue.setState({ job: jobOf({ properties: { port: 81 } }) });
  expect(settleKept([unit("b", "v2", { port: 80 }), unit("c", "v2", { port: 81 })])).toBe(false);
  expect(now()).toMatchObject({ ok: 1, kept: 1, fail: 1 });
  expect(settleKept([unit("b", "v2", { port: 81 })])).toBe(true);
  settleKept([unit("b", "v3", { port: 80 })]);
  expect(now()).toMatchObject({ ok: 2, kept: 0, fail: 1 });
});

test("секрет сервер не отдаёт: что его записали, видно по версии", () => {
  queue.setState({ job: jobOf({ properties: { pass: "x" } }) });
  expect(settleKept([unit("b", "v1", {}, { pass: true })])).toBe(false);
  expect(settleKept([unit("b", "v2", {}, { pass: true })])).toBe(true);
});

test("сервер применил принятое, пока идёт шаг после операции: консоль не остаётся занятой", async () => {
  const job = jobOf({ properties: { port: 81 } });
  const only = { ...operation, items: items.slice(0, 2) };
  const rows = [...job.rows.slice(0, 2), { uid: "r", name: "r", step: "s", own: { state: "wait" as const } }];
  const run = () => {
    settleKept([unit("b", "v2", { port: 81 })]);
    return Promise.resolve(undefined);
  };
  const full = { ...job, operation: only, rows, after: [{ row: 2, run }] };
  queue.setState({ job: full });
  await runAfter(full);
  const shown = queue.getState().job;
  expect(shown && isDone(shown)).toBe(true);
  expect(now()).toMatchObject({ ok: 3, kept: 0 });
});

test("сервер применил принятое, пока идёт операция: следующий ответ о ходе этого не стирает", async () => {
  const going = { ...operation, state: "running" } as Operation;
  const read = () => {
    settleKept([unit("b", "v2", { port: 81 })]);
    return Promise.resolve(operation);
  };
  await showJob({ ...jobOf({ properties: { port: 81 } }), operation: going }, 0, read);
  expect(now()).toMatchObject({ ok: 2, kept: 0, fail: 1 });
});
