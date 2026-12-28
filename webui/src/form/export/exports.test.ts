import { expect, test } from "vitest";
import type { Export, ExportPart } from "../../core/api/gen/contract.schemas";
import { absentCameras, failedCameras, failedCode, failedWords, outcome, retryOf } from "./exports";

const parts = (...list: [uid: string, state: ExportPart["state"]][]) =>
  list.map(([uid, state]) => ({ uid, state, percent: 100 }));
const job = (more: Partial<Export>) => ({ state: "done", parts: [], ...more }) as unknown as Export;

test("неудачные камеры: считаем камеры, а не части", () => {
  const two = job({ parts: parts(["a", "ok"], ["a", "fail"], ["a", "fail"], ["b", "ok"], ["c", "cancel"]) });
  expect(failedCameras(two)).toEqual({ n: 2, total: 3 });
  expect(failedCameras(job({ parts: parts(["a", "ok"], ["b", "run"], ["c", "wait"]) }))).toEqual({ n: 0, total: 3 });
});

test("в общем файле нет камеры, от которой не вышло ничего", () => {
  expect(absentCameras(job({ parts: parts(["a", "ok"], ["a", "fail"], ["b", "fail"], ["b", "fail"]) }))).toEqual(["b"]);
  expect(absentCameras(job({ parts: parts(["a", "ok"], ["b", "ok"]) }))).toEqual([]);
});

test("«без файла» — только когда неудачные камеры не дали ничего", () => {
  const some = (...list: Parameters<typeof parts>) => failedWords(job({ parts: parts(...list) }));
  expect(some(["a", "ok"], ["b", "fail"])).toEqual({ n: 1, total: 2, some: "no" });
  expect(some(["a", "ok"], ["a", "fail"], ["b", "fail"])).toEqual({ n: 2, total: 2, some: "yes" });
});

test("причину называем, когда она одна", () => {
  const codes = (...list: ExportPart["code"][]) =>
    failedCode(job({ parts: list.map((code) => ({ uid: "a", state: "fail", percent: 0, ...(code && { code }) })) }));
  expect(codes("offline", "offline")).toBe("offline");
  expect(codes("offline", "limit")).toBeUndefined();
  expect(codes("offline", undefined)).toBeUndefined();
  expect(codes(undefined)).toBeUndefined();
});

test("«Готово» — только когда вышли все камеры", () => {
  const some = parts(["a", "ok"], ["b", "fail"]);
  expect(outcome(job({ parts: some }))).toBe("partly");
  expect(outcome(job({ parts: parts(["a", "ok"], ["b", "ok"]) }))).toBe("done");
  // Остальные состояния сервер называет сам
  const others = ["queued", "running", "failed", "cancelled", "expired"] as const;
  expect(others.map((state) => outcome(job({ state, parts: some })))).toEqual(others);
});

test("повтор задания — последний; удалили — повтора нет", () => {
  const first = job({ id: "1", createdAt: "2026-12-23T10:00:00Z" });
  const old = job({ id: "2", retryOf: "1", createdAt: "2026-12-23T11:00:00Z" });
  // Смещение другое, а момент позже
  const last = job({ id: "3", retryOf: "1", createdAt: "2026-12-23T09:30:00-03:00" });
  const next = job({ id: "4", retryOf: "3", createdAt: "2026-12-23T13:00:00Z" });
  expect(retryOf(first, [old, last, first])).toBe(last);
  expect(retryOf(last, [next, old, last, first])).toBe(next);
  expect(retryOf(first, [first, next])).toBeUndefined();
  // Повтор повтора: первый ничего не дал — ведём к следующему; дал камеру — её файл только в нём
  expect(retryOf(first, [next, last, first])).toBe(next);
  const some = { ...last, parts: parts(["a", "ok"], ["b", "fail"]) };
  expect(retryOf(first, [next, some, first])).toBe(some);
});
