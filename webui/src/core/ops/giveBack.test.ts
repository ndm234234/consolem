import { expect, test } from "vitest";
import type { Operation, OperationItem, UnitKind } from "../api/gen/contract.schemas";
import { backState, doneLines, isUnsure, linksOf, revertedBy, staysOf, sumOf } from "./giveBack";
import { ApiError } from "../api/problem";
import type { Job, JobRow, Sent } from "./queue";

const item = (index: number, targetId: string, state: string, code: string | null = null) =>
  ({ index, targetId, state, code }) as OperationItem;
const operation = (id: string, ...items: OperationItem[]) => ({ id, state: "done", items }) as unknown as Operation;
const row = (uid: string, at: number, more: Partial<JobRow> = {}): JobRow => ({
  uid,
  name: uid,
  step: "s",
  item: at,
  ...more,
});

test("итог отката ложится на удачные шаги с конца; о ком сервер промолчал, тот не возвращён", () => {
  const done = operation("o", item(0, "a", "ok"), item(1, "b", "fail"), item(2, "a", "ok"), item(3, "c", "ok"));
  const whole = revertedBy(
    done,
    operation("r", item(0, "c", "ok"), item(1, "a", "fail", "VERSION_MISMATCH"), item(2, "a", "ok")),
  );
  expect([3, 2, 0].map((i) => backState(whole.get(i)).state)).toEqual(["ok", "fail", "ok"]);
  const part = revertedBy(done, operation("r", item(0, "a", "ok")));
  expect([...part.keys()]).toEqual([2]);
  expect(backState(part.get(0))).toEqual({ state: "fail" });
});

test("«принято, применится» и остановленный откат — не «возвращено»", () => {
  const kept = { ...item(0, "a", "fail", "SERVER_OFFLINE"), params: { kept: "k" } } as unknown as OperationItem;
  expect(backState(kept).state).toBe("kept");
  expect(backState(item(0, "a", "cancel")).state).toBe("cancel");
});

test("цепочка: повтор и то, что он повторял, от новой к старой; числа — вместе", () => {
  const first: Job = {
    title: "A",
    operation: operation("o1", item(0, "a", "ok"), item(1, "b", "fail"), item(2, "c", "fail"), item(3, "d", "cancel")),
    rows: ["a", "b", "c", "d"].map((uid, i) => row(uid, i)),
  };
  const again: Job = {
    title: "A",
    operation: operation("o2", item(0, "b", "ok"), item(1, "c", "fail")),
    rows: [row("b", 0), row("c", 1)],
    earlier: [first],
  };
  const links = linksOf(again);
  expect(links.map((l) => l.operation.id)).toEqual(["o2", "o1"]);
  expect(doneLines(links).map((l) => l.row.uid)).toEqual(["b", "a"]);
  // Отменённый шаг повтор не берёт, и применённым он от этого не становится
  expect(sumOf(again)).toEqual({ ok: 2, total: 4, stopped: false });
  expect(sumOf(first)).toEqual({ ok: 1, total: 4, stopped: true });
});

test("повтор одного шага после операции: операция возвращается один раз, доделанная строка — одна", () => {
  const of = operation("o1", item(0, "a", "ok"));
  const rule = { uid: "", name: "правило", step: "r", rule: {} };
  const undo = () => Promise.resolve();
  const first: Job = { title: "A", operation: of, rows: [row("a", 0), { ...rule, own: { state: "ok", undo } }] };
  const again: Job = { title: "A", operation: of, rows: [{ ...rule, own: { state: "ok", undo } }], earlier: [first] };
  const links = linksOf(again);
  expect(links).toHaveLength(1);
  // Оба обратных запроса на месте
  expect(links[0]?.lines.filter((l) => l.row.own?.undo)).toHaveLength(2);
  expect(doneLines(links).map((l) => l.row.name)).toEqual(["правило", "a"]);
});

test("чего сервер не вернёт, видно до нажатия", () => {
  const kind = (code: string, more: object = {}) => [code, { kind: code, schema: {}, ...more } as unknown as UnitKind];
  const kinds = new Map([
    kind("cam", { capabilities: ["delete"], schema: { properties: { pass: { writeOnly: true } } } }),
    kind("map", { capabilities: ["restore"] }),
    kind("volume", { implements: ["vms.volume/1"] }),
  ] as [string, UnitKind][]);
  const why = (sent: Omit<Sent, "item"> & { item: object }, state = "ok") =>
    staysOf(
      { kinds, can: () => true },
      { row: row("a", 0, { sent: { ...sent, item: { uid: "a", ...sent.item } } }), item: item(0, "a", state) },
    );
  expect(why({ item: { delete: true }, kind: "cam" })).toBe("delete");
  expect(why({ item: { delete: true }, kind: "map" })).toBeNull();
  expect(why({ item: { action: "reboot" } })).toBe("action");
  expect(why({ item: { folders: [] } })).toBe("folders");
  expect(why({ item: { patch: { properties: { pass: "x" } } }, kind: "cam" })).toBe("secret");
  expect(why({ item: { patch: { properties: { key: "x" } } }, kind: "volume", secrets: { key: true } })).toBe("secret");
  expect(why({ item: { patch: { properties: { sizeBytes: 1 } } }, kind: "volume" })).toBe("size");
  expect(why({ item: { patch: { properties: { host: "h" } } }, kind: "volume" })).toBe("place");
  // Адрес камеры — не место тома: его сервер возвращает
  expect(why({ item: { patch: { name: "n", properties: { host: "h" } } }, kind: "cam" })).toBeNull();
  // Принятое применилось после конца операции: в её итоге шаг неудачный
  expect(why({ item: { patch: { name: "n" } }, kind: "cam" }, "fail")).toBe("later");
  const after = (own: JobRow["own"]) =>
    staysOf(
      { kinds, can: () => true },
      { row: { uid: "", name: "r", step: "r", ...(own && { own }) }, item: undefined },
    );
  expect(after({ state: "ok" })).toBe("after");
  expect(after({ state: "ok", undo: () => Promise.resolve() })).toBeNull();
});

test("«неизвестно» — когда сервер промолчал или ответ потерялся, и только тогда", () => {
  const again = () => Promise.resolve();
  const plain = row("a", 0);
  const refused = (status: number): Job => ({
    title: "A",
    operation: operation(""),
    rows: [plain],
    refused: { error: new ApiError(status, null), again },
  });
  expect([0, 502, 422].map((status) => isUnsure(refused(status), plain))).toEqual([true, true, false]);
  const silent = row("a", 0, { own: { state: "fail" } });
  const known = row("a", 0, { own: { state: "fail", error: { code: "BUSY" } } });
  const stays = row("a", 0, { own: { state: "fail" }, stays: "secret" });
  for (const kind of ["return", "delete"] as const) {
    const job: Job = { kind, title: "A", operation: operation("r"), rows: [silent, known, stays] };
    expect(job.rows.map((r) => isUnsure(job, r))).toEqual([true, false, false]);
  }
});
