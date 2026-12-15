import { InfiniteQueryObserver, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GetTreeChildren200, StreamMessage, TreeNode, Unit } from "../api/gen/contract.schemas";
import { createLiveUpdates } from "./liveUpdates";
import { branchKey, unitKey } from "./queries";

const node = (id: string): TreeNode => ({
  id,
  kind: "camera",
  name: id,
  parentId: "d",
  hasChildren: false,
  unit: { uid: id, kind: "camera", name: id, parentId: "d", brief: { ip: "1", enabled: true } },
});
const unit = (uid: string, more: Partial<Unit> = {}): Unit => ({
  uid,
  kind: "camera",
  name: `${uid} новое`,
  parentId: "d",
  version: "v2",
  properties: { ip: "2", login: "x" },
  status: { link: "offline" },
  ...more,
});
const event = (type: StreamMessage["type"], more: Partial<StreamMessage> = {}): StreamMessage => ({
  id: "1",
  at: "",
  type,
  ...more,
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(ids: string[]) {
  const client = new QueryClient();
  const key = branchKey("folders", "d");
  const page: GetTreeChildren200 = { items: ids.map(node) };
  client.setQueryData(key, { pages: [page], pageParams: [null] });
  const readUnits = vi.fn((uids: string[]) => Promise.resolve(uids.map((u) => unit(u))));
  const live = createLiveUpdates({ client, readUnits, idsMax: 200 });
  const rows = () => client.getQueryData<{ pages: GetTreeChildren200[] }>(key)?.pages[0]?.items ?? [];
  return { client, key, readUnits, live, rows };
}

describe("события потока", () => {
  test("100 событий — одно чтение и одно обновление", async () => {
    const ids = Array.from({ length: 100 }, (_, i) => `c${i}`);
    const { client, key, readUnits, live, rows } = setup(ids);
    const seen = vi.fn();
    new InfiniteQueryObserver(client, {
      queryKey: key,
      queryFn: () => Promise.resolve({ items: [] }),
      initialPageParam: null,
      getNextPageParam: () => null,
      staleTime: Infinity,
    }).subscribe(seen);
    for (const entityId of ids) live.push(event("entity.changed", { kind: "camera", entityId }));
    await vi.runAllTimersAsync();
    expect(readUnits).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(rows().every((n) => n.unit?.status?.link === "offline")).toBe(true);
  });

  test("состояние доходит и до строк таблиц", async () => {
    const { client, live } = setup([]);
    const tables = [
      { key: ["units", "all"], data: [unit("c1", { status: { link: "online" } })] },
      { key: ["units", "contents"], data: { pages: [{ items: [unit("c1")] }], pageParams: [null] } },
      { key: ["units", "nested"], data: { pages: [{ found: [{ node: node("c1"), at: null }] }], pageParams: [null] } },
    ];
    for (const { key, data } of tables) {
      client.setQueryData(key, data);
      new QueryObserver(client, { queryKey: key, staleTime: Infinity }).subscribe(() => undefined);
    }
    live.push(event("entity.changed", { entityId: "c1", version: "v2", payload: { status: true } }));
    await vi.runAllTimersAsync();
    for (const { key } of tables) expect(JSON.stringify(client.getQueryData(key))).toContain('"link":"offline"');
  });

  test("чужая правка видна в строке: имя, связь и только свойства строки", async () => {
    const { live, rows } = setup(["c1", "c2"]);
    live.push(event("entity.changed", { entityId: "c1", version: "v2" }));
    await vi.runAllTimersAsync();
    expect(rows()[0]).toMatchObject({ name: "c1 новое", unit: { version: "v2", brief: { ip: "2", enabled: true } } });
    expect(rows()[0]?.unit?.brief).not.toHaveProperty("login");
    expect(rows()[1]?.name).toBe("c2");
  });

  test("объекта нет на экране — запроса нет", async () => {
    const { live, readUnits } = setup(["c1"]);
    live.push(event("entity.changed", { entityId: "x" }));
    await vi.runAllTimersAsync();
    expect(readUnits).not.toHaveBeenCalled();
  });

  test("открытая карточка: своя правка не перечитывается, чужая и состояние — да", async () => {
    const { client, live } = setup([]);
    const queryFn = vi.fn(() => Promise.resolve(unit("c1")));
    new QueryObserver(client, { queryKey: unitKey("c1"), queryFn }).subscribe(() => undefined);
    await vi.runAllTimersAsync();
    const reads = async (more: Partial<StreamMessage>) => {
      queryFn.mockClear();
      live.push(event("entity.changed", { entityId: "c1", ...more }));
      await vi.runAllTimersAsync();
      return queryFn.mock.calls.length;
    };
    expect(await reads({ version: "v2" })).toBe(0);
    expect(await reads({ version: "v3" })).toBe(1);
    expect(await reads({ version: "v2", payload: { status: { link: "online" } } })).toBe(1);
  });

  test("tree.changed помечает только свою ветку", async () => {
    const { client, live } = setup(["c1"]);
    const other = branchKey("servers", "d");
    client.setQueryData(other, { pages: [], pageParams: [] });
    live.push(event("tree.changed", { layout: "folders", parentIds: ["d"] }));
    await vi.runAllTimersAsync();
    expect(client.getQueryState(branchKey("folders", "d"))?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  });

  test("stream.reset перечитывает открытое", async () => {
    const { client, key, live } = setup(["c1"]);
    live.push(event("stream.reset"));
    await vi.runAllTimersAsync();
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });
});
