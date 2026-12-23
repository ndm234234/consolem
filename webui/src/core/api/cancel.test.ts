import { QueryObserver, type QueryKey, type QueryObserverOptions } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { meQuery } from "../kinds/queries";
import { writePersonal } from "../personal";
import { firstUnitsQuery } from "../units/lists";
import { ConsoleQueryClient } from "./queryClient";
import { send } from "./send";
import { apiStatus } from "./status";
import "../../../../api/client.js";

// Путь чтения целиком: список → сгенерированный клиент → send → api/client.js → fetch
vi.hoisted(() => {
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("location", { search: "?api=http://vms" });
});

/** Запросы, которые ушли в сеть: ответ — когда скажет тест. Прервали — отказ с причиной, как у fetch браузера. */
let sent: { url: string; aborted: () => boolean; answer: (body: unknown, init?: ResponseInit) => void }[] = [];
beforeEach(() => {
  sent = [];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", (url: string, { signal }: RequestInit) => {
    if (signal?.aborted) return Promise.reject(signal.reason as Error);
    return new Promise<Response>((ok, fail) => {
      signal?.addEventListener("abort", () => {
        fail(signal.reason as Error);
      });
      const answer = (body: unknown, init?: ResponseInit) => {
        ok(Response.json(body, init));
      };
      sent.push({ url, answer, aborted: () => signal?.aborted === true });
    });
  });
});
afterEach(() => void vi.useRealTimers());

const list = firstUnitsQuery({ q: "нет" }, 20);
const MORE = { items: [], nextCursor: "2" };
function setup() {
  const client = new ConsoleQueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  /** Экран со списком; вернёт, как его закрыть */
  const show = <T, K extends QueryKey>(query: QueryObserverOptions<T, Error, T, T, K>) =>
    new QueryObserver(client, query).subscribe(() => undefined);
  const settle = () => vi.advanceTimersByTimeAsync(0);
  return { client, show, settle, state: () => client.getQueryState(list.queryKey) };
}

test("экран ушёл, пока список читали: запрос прерван, следующих страниц нет, это не ошибка", async () => {
  const { show, settle, state } = setup();
  const close = show(list);
  await settle();
  close();
  expect(sent.map((r) => r.aborted())).toEqual([true]);
  sent[0]?.answer(MORE);
  await settle();
  expect(sent).toHaveLength(1);
  expect(state()).toMatchObject({ status: "pending", fetchStatus: "idle", error: null });

  // Вернулись — список читается с начала
  show(list);
  await settle();
  sent[1]?.answer({ items: [] });
  await settle();
  expect(state()).toMatchObject({ status: "success", data: [] });
});

test("списка ждут через client.query(): экран ушёл — запрос не прерван, список дочитан", async () => {
  const { client, show, settle } = setup();
  const close = show(list);
  const waited = client.query(list);
  await settle();
  close();
  sent[0]?.answer(MORE);
  await settle();
  sent[1]?.answer({ items: [] });
  await expect(waited).resolves.toEqual([]);
  expect(sent.map((r) => r.aborted())).toEqual([false, false]);
});

test("чтение ждёт повтора после 503: экран ушёл — повтора нет, уведомление снято", async () => {
  const { show, settle } = setup();
  const close = show(list);
  await settle();
  sent[0]?.answer({ code: "UPSTREAM_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "5" } });
  await settle();
  expect(apiStatus.getState().waiting).toMatchObject({ sec: 5 });
  close();
  await settle();
  expect(apiStatus.getState().waiting).toBeNull();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent).toHaveLength(1);
});

test("отказ отменённого чтения — причина отмены, а не обрыв сети", async () => {
  const cancel = new AbortController();
  const left = new Error("экран ушёл");
  const refused = expect(send("/units", { signal: cancel.signal })).rejects.toBe(left);
  await vi.advanceTimersByTimeAsync(0);
  cancel.abort(left);
  await refused;
});

test("запись не отменяется: сервер мог её выполнить", async () => {
  const cancel = new AbortController();
  const saved = send("/units/1", { method: "PATCH", body: "{}", signal: cancel.signal });
  await vi.advanceTimersByTimeAsync(0);
  cancel.abort();
  sent[0]?.answer({ uid: "1" });
  await expect(saved).resolves.toEqual({ uid: "1" });
});

test("встроенный сервер: отменённое чтение до него не доходит", async () => {
  const handle = vi.fn();
  const raw = window.ConsolemApi?.create({ server: { handle }, latency: 0 }).raw;
  await expect(raw?.("GET", "/units", undefined, {}, AbortSignal.abort())).rejects.toThrow();
  expect(handle).not.toHaveBeenCalled();
});

test("пользователь сменился, пока шёл прежний /me: его поздний ответ не возвращает прежнего", async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  const { client, show, settle } = setup();
  show(meQuery);
  await settle();
  sent[0]?.answer({ userId: "a", login: "a", timezone: "UTC" });
  await settle();
  void client.invalidateQueries({ queryKey: meQuery.queryKey });
  await settle();
  void client.invalidateQueries({ queryKey: meQuery.queryKey });
  await settle();
  expect(sent).toHaveLength(3);
  sent[2]?.answer({ userId: "b", login: "b", timezone: "UTC" });
  await settle();
  sent[1]?.answer({ userId: "a", login: "a", timezone: "UTC" });
  await settle();
  writePersonal("cfg.detWizard", 1);
  expect(client.getQueryData(meQuery.queryKey)?.userId).toBe("b");
  expect([...kept]).toEqual([
    ["consolem.personal", "b "],
    ["cfg.detWizard", "1"],
  ]);
});
