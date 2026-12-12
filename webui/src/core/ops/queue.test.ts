import { expect, test, vi } from "vitest";
import type { Operation } from "../api/gen/contract.schemas";
import { dismiss, isDone, queue, rowState, runAfter, track, type Job } from "./queue";

const op = (state: string, done = 0) => ({ id: "o1", state, done, total: 2, items: [] as unknown[] }) as Operation;

test("мгновенную операцию не показывает, долгую показывает до конца", async () => {
  await track("A", op("done", 2));
  expect(queue.getState().job).toBeNull();
  const read = vi.fn().mockResolvedValueOnce(op("running", 1)).mockResolvedValueOnce(op("done", 2));
  expect((await track("B", op("running"), new Map(), 0, read)).done).toBe(2);
  expect(queue.getState().job?.operation.state).toBe("done");
  dismiss();
});

test("обрыв связи — спрашивает снова; связи нет совсем — отказ", async () => {
  const read = vi.fn().mockRejectedValueOnce(new Error("сеть")).mockResolvedValueOnce(op("done", 2));
  expect((await track("B", op("running"), new Map(), 0, read)).state).toBe("done");
  await expect(track("B", op("running"), new Map(), 0, () => Promise.reject(new Error("сеть")))).rejects.toThrow();
  dismiss();
});

test("шаги после операции: прошла целиком — идут по одному; нет — «отменены до выполнения»", async () => {
  const done = (state: string) =>
    ({ ...op("done", 1), items: [{ index: 0, targetId: "u", state }] }) as unknown as Operation;
  const job = (state: string, run: () => Promise<void>): Job => ({
    title: "A",
    operation: done(state),
    rows: [
      { uid: "u", name: "u", step: "s", item: 0 },
      { uid: "u", name: "r", step: "s", own: { state: "wait" } },
    ],
    after: [{ row: 1, run: async () => (await run(), async () => {}) }],
  });
  const run = vi.fn(() => Promise.resolve());
  const fresh = job("ok", run);
  expect(isDone(fresh)).toBe(false);
  const ok = await runAfter(fresh);
  expect(run).toHaveBeenCalledOnce();
  expect(ok.undos).toHaveLength(1);
  expect(ok.job.rows.map((r) => rowState(ok.job, r))).toEqual(["ok", "ok"]);
  expect(isDone(ok.job)).toBe(true);
  const bad = await runAfter(job("fail", run));
  expect(run).toHaveBeenCalledOnce();
  expect(bad.job.rows.map((r) => rowState(bad.job, r))).toEqual(["fail", "cancel"]);
  const err = await runAfter(job("ok", () => Promise.reject(new Error("нет"))));
  expect(err.job.rows[1]?.own?.state).toBe("fail");
  expect(err.undos).toHaveLength(0);
  const refused = { ...job("ok", run), refused: { error: null, again: () => Promise.resolve() } };
  expect(refused.rows.map((r) => rowState(refused, r))).toEqual(["fail", "cancel"]);
});
