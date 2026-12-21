import { expect, test, vi } from "vitest";
import type { Operation } from "../api/gen/contract.schemas";
import { rowState, runAfter, type AfterStep, type Job } from "./queue";

const operation = (...states: string[]) =>
  ({
    id: "o1",
    state: "done",
    items: states.map((state, index) => ({ index, targetId: `u${String(index)}`, state })),
  }) as unknown as Operation;
const job = (of: Operation, ...steps: Omit<AfterStep, "row">[]): Job => ({
  title: "A",
  operation: of,
  rows: [
    ...of.items.map(({ index, targetId }) => ({ uid: targetId, name: targetId, step: "s", item: index })),
    ...steps.map((_, i) => ({ uid: "", name: `r${String(i)}`, step: "r", own: { state: "wait" as const }, rule: {} })),
  ],
  after: steps.map((s, i) => ({ ...s, row: of.items.length + i })),
});
const states = (j: Job) => j.rows.map((r) => rowState(j, r));

test("своё условие шага: правило идёт и после операции, которая прошла не целиком", async () => {
  const made = vi.fn(() => Promise.resolve({ rule: "R" }));
  const enough = (op: Operation) => op.items.some((i) => i.state === "ok");
  const part = await runAfter(job(operation("ok", "fail"), { run: made, ready: enough }));
  expect(states(part.job)).toEqual(["ok", "fail", "ok"]);
  // Записанное правило отчёт открывает по id; отменять его вместе с операцией нечем
  expect(part.job.rows[2]?.rule).toEqual({ id: "R" });
  expect(part.undos).toEqual([]);
  const none = await runAfter(job(operation("fail", "fail"), { run: made, ready: enough }));
  expect(states(none.job)).toEqual(["fail", "fail", "cancel"]);
  expect(made).toHaveBeenCalledOnce();
});

test("отказ одного правила не останавливает следующее и остаётся в своей строке", async () => {
  const error = new Error("нет");
  const { job: end } = await runAfter(
    job(operation("ok"), { run: () => Promise.reject(error) }, { run: () => Promise.resolve({ rule: "R" }) }),
  );
  expect(states(end)).toEqual(["ok", "fail", "ok"]);
  expect(end.rows[1]).toMatchObject({ own: { error }, rule: {} });
});

test("шаг не начался: своя причина остаётся в строке; у выполненного — его пометка и откат", async () => {
  const undo = () => Promise.resolve();
  const { job: end, undos } = await runAfter(
    job(
      operation("fail"),
      { run: () => Promise.resolve(undefined), ready: () => false, why: () => "детектора нет" },
      { run: () => Promise.resolve({ rule: "R", undo, note: "1 из 2" }), ready: () => true },
    ),
  );
  expect(end.rows[1]?.own).toEqual({ state: "cancel", note: "детектора нет" });
  expect(end.rows[2]).toMatchObject({ own: { state: "ok", note: "1 из 2" }, rule: { id: "R" } });
  expect(undos).toEqual([undo]);
});
