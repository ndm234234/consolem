import { InfiniteQueryObserver, QueryObserver, type QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { StreamMessage, Unit } from "../api/gen/contract.schemas";
import { ConsoleQueryClient } from "../api/queryClient";
import { createLiveUpdates } from "./liveUpdates";
import { unitNode } from "./queries";

const unit = (uid: string, kind: string, parentId: string | null = null): Unit => ({
  uid,
  kind,
  name: uid,
  parentId,
  domainId: "d",
  version: "v1",
  properties: {},
});
const page = (data: object) => ({ pages: [{ next: null, ...data }], pageParams: [null] });
const CAMERAS = { implements: "vms.camera/1" };

/** Таблицы: ключ и то, что в них прочитано. Камера c2 стоит в регистраторе nvr1; регистратор nvr2 пустой */
const SERVER: [QueryKey, object] = [
  ["units", "contents", { serverId: "s1", ...CAMERAS }],
  page({ items: [unit("c1", "camera"), unit("c2", "camera", "nvr1")] }),
];
const DOMAIN: [QueryKey, object] = [
  ["units", "domain", { domainId: "d", ...CAMERAS }, null],
  page({ items: [unit("c1", "camera"), unit("c2", "camera", "nvr1")], parents: [unit("nvr1", "ipsrv")] }),
];
const HARDWARE: [QueryKey, object] = [
  ["units", "domain", { domainId: "d", kind: "ipsrv,acfa" }, null],
  page({ items: [unit("nvr1", "ipsrv"), unit("nvr2", "ipsrv")], parents: [] }),
];
const ACS: [QueryKey, object] = [
  ["units", "all", { implements: "vms.acs/1", domainId: "d" }],
  [unit("acs", "acfa"), unit("lock", "acfa_lock", "acs")],
];
const FOLDER: [QueryKey, object] = [
  ["units", "nested", "f1"],
  page({ found: [{ node: unitNode(unit("c1", "camera")), at: "f1" }], folders: ["f1", "f2"] }),
];
const STREAMS: [QueryKey, object] = [
  ["units", "all", { implements: "vms.stream/1", domainId: "d" }],
  [unit("main", "stream", "c1")],
];
/** Домен со всеми вложенными: прочитаны и объекты без папки */
const LOOSE: [QueryKey, object] = [["units", "nested", "d"], page({ found: [], folders: ["d", "f1"], loose: "d" })];

beforeEach(() => {
  vi.useFakeTimers();
  refusals = 0;
});
afterEach(() => void vi.useRealTimers());

/** Сколько идёт ответ, мс: дольше, чем копят события */
const TAKES = 300;
/** Ответы, которых не будет: сервер откажет столько раз */
let refusals = 0;
/** Открытые таблицы и поток; reads — что прочитали заново */
function setup(...tables: [QueryKey, object][]) {
  const client = new ConsoleQueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["kinds"], {
    list: {
      items: [
        { kind: "server", implements: ["vms.server/1"] },
        { kind: "camera", implements: ["vms.camera/1"] },
        { kind: "acfa_lock", implements: ["vms.acs/1"] },
        { kind: "agent", capabilities: ["folders"] },
      ],
    },
  });
  client.setQueryData(
    ["units", "first", { implements: "vms.server/1" }, 1000],
    [unit("s1", "server"), unit("s2", "server"), { ...unit("s8", "server"), domainId: "d8" }],
  );
  const reads: QueryKey[] = [];
  const open = tables.map(([queryKey, data]) => {
    client.setQueryData(queryKey, data);
    const queryFn = async () => {
      await new Promise((done) => setTimeout(done, TAKES));
      reads.push(queryKey);
      if (refusals-- > 0) throw new Error("503");
      return Array.isArray(data) ? data : (data as { pages: object[] }).pages[0];
    };
    const observer = Array.isArray(data)
      ? new QueryObserver(client, { queryKey, queryFn })
      : new InfiniteQueryObserver(client, {
          queryKey,
          queryFn,
          initialPageParam: null,
          getNextPageParam: () => null,
        });
    return observer.subscribe(() => undefined);
  });
  const live = createLiveUpdates({ client, readUnits: () => Promise.resolve([]), idsMax: 200 });
  const event = (type: StreamMessage["type"], rest: Partial<StreamMessage>) =>
    live.push({ id: "1", at: "", type, ...rest });
  return {
    client,
    reads,
    close: () => open.forEach((stop) => stop()),
    event,
    touch: (...parentIds: string[]) => event("tree.changed", { layout: "servers", parentIds }),
  };
}

describe("таблицы устройств", () => {
  test.each<[string, [QueryKey, object], string, string]>([
    ["сервера: изменилось на нём", SERVER, "s1", "s2"],
    ["сервера: изменилось в его регистраторе", SERVER, "nvr1", "nvr9"],
    ["домена: изменилось на его сервере", DOMAIN, "s2", "s8"],
    ["домена: изменилось прямо в нём", DOMAIN, "d", "d8"],
    ["домена: изменилось в его регистраторе", DOMAIN, "nvr1", "nvr9"],
    ["СКУД: изменилось под контроллером", ACS, "acs", "acs9"],
    ["папки: изменилось в подпапке без устройств", FOLDER, "f2", "f3"],
    ["папки: изменилось на сервере — таблицу папки не читают", FOLDER, "f1", "s1"],
    ["домена со всеми вложенными: изменилось на сервере, без папки", LOOSE, "s1", "s8"],
  ])("таблица %s", async (_, table, own, foreign) => {
    const { reads, touch } = setup(table);
    touch(foreign);
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
    touch(own);
    await vi.runAllTimersAsync();
    expect(reads).toEqual([table[0]]);
  });

  test("домена: первый канал в регистраторе, который виден в другом отборе, — читают оба", async () => {
    const { reads, touch } = setup(DOMAIN, HARDWARE);
    touch("nvr2");
    await vi.runAllTimersAsync();
    expect(reads).toEqual([DOMAIN[0], HARDWARE[0]]);
  });

  test("сервера: создали камеру, а ветку не назвали — читают; создали другое — нет", async () => {
    const { reads, event } = setup(SERVER);
    event("entity.created", { kind: "relay", entityId: "r1" });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
    event("entity.created", { kind: "camera", entityId: "c3" });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([SERVER[0]]);
  });

  test("потоки домена: читают ради новой камеры, а не ради состояний", async () => {
    const { reads, event, touch } = setup(STREAMS);
    touch("s1", "d", "c1");
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
    event("entity.created", { kind: "camera", entityId: "c3" });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([STREAMS[0]]);
  });

  test("потоки домена: камеру создали не здесь, а сюда перевели — читают; изменили известную — нет", async () => {
    const { reads, event } = setup(STREAMS);
    event("entity.changed", { kind: "camera", entityId: "c1", version: "v2" });
    event("entity.changed", { kind: "camera", entityId: "c3", version: "v1", payload: { status: true } });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
    event("entity.changed", { kind: "camera", entityId: "c3", version: "v2" });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([STREAMS[0]]);
  });

  test("домена со всеми вложенными: объект без папки и без сервера назовёт только его событие", async () => {
    const { reads, event } = setup(LOOSE, FOLDER);
    event("entity.created", { kind: "agent", entityId: "a1" });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([LOOSE[0]]);
  });

  test("объекты СКУД одной камеры — не таблица: их не читают", async () => {
    const { reads, event, touch } = setup([["units", "all", { implements: "vms.acs/1", ref: "c1" }], []]);
    touch("s1", "d", "c1");
    event("entity.created", { kind: "acfa_lock", entityId: "lock2" });
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
  });

  test.each<[string, [QueryKey, object], string, string]>([
    ["сервер", SERVER, "server", "s1"],
    ["домен", DOMAIN, "domain", "d"],
    ["папку", FOLDER, "folder", "f1"],
  ])("%s удалили — его таблицу не читают", async (_, table, kind, entityId) => {
    const { reads, event, touch } = setup(table);
    event("entity.deleted", { kind, entityId });
    touch(entityId, "d", "s1");
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
  });

  test.each([
    ["оно есть в ответе — прочитают ещё раз", "f2", 2],
    ["в ответе его нет — больше не читают", "f9", 1],
  ])("таблицу читают, а назвали место, которого в ней не было: %s", async (_, place, times) => {
    const { reads, client, touch } = setup(FOLDER);
    client.setQueryData(FOLDER[0], page({ found: [], folders: ["f1"] }));
    void client.invalidateQueries({ queryKey: FOLDER[0] });
    touch(place);
    await vi.advanceTimersByTimeAsync(20);
    expect(reads).toHaveLength(0);
    await vi.runAllTimersAsync();
    expect(reads).toHaveLength(times);
  });

  test("строки удаляют одну за другой — таблицу читают сразу, а потом раз в 3 секунды", async () => {
    const { reads, event } = setup(SERVER);
    event("entity.deleted", { kind: "camera", entityId: "c1" });
    await vi.advanceTimersByTimeAsync(TAKES + 200);
    expect(reads).toHaveLength(1);
    for (let i = 0; i < 20; i++) {
      event("entity.deleted", { kind: "camera", entityId: "c2" });
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(reads).toHaveLength(2);
  });

  test("прочитать не вышло — читают снова, но не без конца", async () => {
    const { reads, touch } = setup(SERVER);
    refusals = 1;
    touch("s1");
    await vi.runAllTimersAsync();
    expect(reads).toHaveLength(2);
    refusals = Infinity;
    touch("s1");
    await vi.runAllTimersAsync();
    expect(reads.length).toBeLessThan(10);
  });

  test("закрытую таблицу не читают", async () => {
    const { reads, close, touch } = setup(SERVER, DOMAIN, ACS);
    close();
    touch("s1", "d");
    await vi.runAllTimersAsync();
    expect(reads).toEqual([]);
  });

  test("события каждую секунду — таблицу читают раз в 3 секунды", async () => {
    const { reads, touch } = setup(SERVER);
    for (let i = 0; i < 30; i++) {
      touch("s1");
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(reads.length).toBeGreaterThan(7);
    expect(reads.length).toBeLessThanOrEqual(10);
  });
});
