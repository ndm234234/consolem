import { QueryObserver, queryOptions, type QueryObserverOptions } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ConsoleQueryClient } from "./queryClient";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Список, который экраны читают с signal, и запрос, который берёт его через client.query(). */
function setup() {
  const client = new ConsoleQueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const server = { list: ["a"] };
  const signals: AbortSignal[] = [];
  const list = queryOptions({
    queryKey: ["list"],
    staleTime: 0,
    queryFn: async ({ signal }) => {
      signals.push(signal);
      // Сервер ответил сразу, ответ в пути: что изменилось потом, в нём нет
      const answer = server.list;
      await new Promise((ok) => setTimeout(ok, 100));
      return answer;
    },
  });
  const count = queryOptions({
    queryKey: ["count"],
    queryFn: async ({ client }) => (await client.query(list)).length,
  });
  /** Экран с useQuery; вернёт, как его закрыть */
  const show = <T>(query: QueryObserverOptions<T, Error, T, T, string[]>) =>
    new QueryObserver(client, query).subscribe(() => undefined);
  return { client, server, signals, list, count, show };
}

test("экраны закрылись и сразу открылись (StrictMode): запрос с вложенным чтением не виснет", async () => {
  const { client, list, count, show } = setup();
  const first = [show(count), show(list)];
  first.forEach((close) => close());
  show(count);
  show(list);
  await vi.runAllTimersAsync();
  expect(client.getQueryState(count.queryKey)).toMatchObject({ status: "success", fetchStatus: "idle", data: 1 });
});

test("экран ушёл, пока список перечитывали: ждущий получает новый список, а не прежний", async () => {
  const { client, server, list, show } = setup();
  const close = show(list);
  await vi.runAllTimersAsync();
  server.list = ["a", "b"];
  const fresh = client.query(list);
  close();
  await vi.runAllTimersAsync();
  await expect(fresh).resolves.toEqual(["a", "b"]);
});

test("ответа никто не ждёт: экран ушёл — чтение отменено", async () => {
  const { client, signals, list, show } = setup();
  const waited = client.query(list);
  await vi.runAllTimersAsync();
  await waited;
  show(list)();
  await vi.runAllTimersAsync();
  expect(signals.map((s) => s.aborted)).toEqual([false, true]);
});

test.each([
  ["после ответа", 100],
  ["до ответа", 0],
])(
  "событие пришло, когда экран закрыт, а ответ ещё в пути; вернулись %s — читаем снова, один раз",
  async (_, pause) => {
    const { client, server, signals, list, count, show } = setup();
    const changed = (...now: string[]) => {
      server.list = now;
      void client.invalidateQueries({ queryKey: count.queryKey });
    };
    const open = () => [show(count), show(list)];
    const screen = open();
    await vi.runAllTimersAsync();
    changed("a", "b");
    await vi.advanceTimersByTimeAsync(0);
    screen.forEach((close) => close());
    await vi.advanceTimersByTimeAsync(0);
    changed("a", "b", "c");
    changed("a", "b", "c", "d");
    await vi.advanceTimersByTimeAsync(pause);
    open();
    await vi.runAllTimersAsync();
    expect(client.getQueryData(count.queryKey)).toBe(4);
    expect(signals).toHaveLength(3);
  },
);
