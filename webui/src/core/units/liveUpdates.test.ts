import { InfiniteQueryObserver, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GetTreeChildren200, StreamMessage, TreeNode, Unit } from "../api/gen/contract.schemas";
import { ConsoleQueryClient } from "../api/queryClient";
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
  const client = new ConsoleQueryClient();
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

  test("новая работа: перечитаны только запуски её вида", async () => {
    const { client, live } = setup([]);
    const runs = ["units", "runs", ["work.run"], { ref: "s1" }];
    const other = ["units", "runs", ["other.run"], { ref: "s1" }];
    for (const key of [runs, other]) client.setQueryData(key, []);
    live.push(event("entity.created", { kind: "work.run", entityId: "w1" }));
    await vi.runAllTimersAsync();
    expect(client.getQueryState(runs)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  });

  /** Открытый список запусков; чтение идёт 300 мс и отдаёт то, что было на сервере в его начале */
  function openRuns() {
    const { client, live } = setup([]);
    const server: Unit[] = [];
    const key = ["units", "runs", ["work.run"], { ref: "s1" }];
    const queryFn = vi.fn(async () => {
      const was = structuredClone(server);
      await new Promise((done) => setTimeout(done, 300));
      return was;
    });
    new QueryObserver(client, { queryKey: key, queryFn, staleTime: 0 }).subscribe(() => undefined);
    const run = (type: "entity.created" | "entity.changed", entityId: string) =>
      live.push(event(type, { kind: "work.run", entityId, payload: { status: true } }));
    return { server, queryFn, run, data: () => client.getQueryData<Unit[]>(key) };
  }

  test("работа началась, пока список читали: состояние в списке свежее", async () => {
    const { server, queryFn, run, data } = openRuns();
    await vi.runAllTimersAsync();
    server.push(unit("w1", { status: { observed: { state: "queued" } } }));
    run("entity.created", "w1");
    await vi.advanceTimersByTimeAsync(150);
    server[0] = unit("w1", { status: { observed: { state: "running" } } });
    run("entity.changed", "w1");
    await vi.runAllTimersAsync();
    expect(data()?.[0]?.status?.observed).toEqual({ state: "running" });
    expect(queryFn).toHaveBeenCalledTimes(3);
  });

  test("работы идут чередой: чтение не обрывается, список не отстаёт и читается не на каждую", async () => {
    const { server, queryFn, run, data } = openRuns();
    await vi.runAllTimersAsync();
    for (let i = 0; i < 12; i++) {
      server.push(unit(`w${i}`));
      run("entity.created", `w${i}`);
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(data()?.length).toBeGreaterThan(8);
    await vi.runAllTimersAsync();
    expect(data()).toHaveLength(12);
    expect(queryFn.mock.calls.length).toBeLessThan(11);
  });

  test("первое чтение ещё идёт, а работа уже новая: она в списке", async () => {
    const { server, run, data } = openRuns();
    await vi.advanceTimersByTimeAsync(50);
    server.push(unit("w1"));
    run("entity.created", "w1");
    await vi.runAllTimersAsync();
    expect(data()).toHaveLength(1);
  });

  /** Срез открыт: список детекторов и отметки по нему; чтения идут 300 мс и отдают то, что было в их начале */
  function openSlice() {
    const { client, live } = setup([]);
    const server: Unit[] = [unit("d0")];
    const read = vi.fn(async () => {
      const was = structuredClone(server);
      await new Promise((done) => setTimeout(done, 300));
      return was;
    });
    const list = { queryKey: ["units", "first", { kind: "det" }, 1000], queryFn: read, staleTime: 0 };
    const fill = { queryKey: ["units", "fill", "det"], staleTime: 60_000 };
    new QueryObserver(client, list).subscribe(() => undefined);
    new QueryObserver(client, {
      ...fill,
      queryFn: async () => ({ count: (await client.query(list)).length }),
    }).subscribe(() => undefined);
    const add = (uid: string) => {
      server.push(unit(uid));
      live.push(event("tree.changed", { layout: "folders", parentIds: ["d"] }));
    };
    return { read, add, count: () => client.getQueryData<{ count: number }>(fill.queryKey)?.count };
  }

  test("объект создан, пока список среза читают: он есть и в отметках среза", async () => {
    const { read, add, count } = openSlice();
    await vi.runAllTimersAsync();
    add("d1");
    await vi.advanceTimersByTimeAsync(250);
    add("d2");
    await vi.runAllTimersAsync();
    expect(count()).toBe(3);
    expect(read).toHaveBeenCalledTimes(3);
  });

  test("объекты создают чередой: отметки среза не отстают, список читают не на каждый", async () => {
    const { read, add, count } = openSlice();
    await vi.runAllTimersAsync();
    for (let i = 1; i <= 12; i++) {
      add(`d${i}`);
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(count()).toBeGreaterThan(8);
    await vi.runAllTimersAsync();
    expect(count()).toBe(13);
    expect(read.mock.calls.length).toBeLessThan(11);
  });

  // Число на кнопке среза — длина списка. События — те, что сервер шлёт консоли, которая эти объекты не наблюдает
  const tree = (branches: Record<string, string[]>) =>
    Object.entries(branches).map(([layout, parentIds]) => event("tree.changed", { layout, parentIds }));
  const made = (kind: string, entityId: string) => event("entity.created", { kind, entityId, version: "v1" });
  const edited = (kind: string, entityId: string, more: Partial<StreamMessage> = {}) =>
    event("entity.changed", { kind, entityId, version: "v3", ...more });
  test.each<[string, StreamMessage[], string[]]>([
    ["новый сервер", [made("server", "s9"), ...tree({ servers: ["unalloc:d", "d"] })], ["серверы"]],
    ["сервер в новом домене", [made("server", "s9"), ...tree({ servers: ["unalloc:d9", "d9"] })], ["серверы"]],
    [
      "новое хранилище",
      [made("archive.local", "a9"), ...tree({ folders: ["s1"], archives: ["s1"], detectors: ["s1", "d"] })],
      ["хранилища", "хранилища домена"],
    ],
    [
      "новый детектор",
      tree({ folders: ["c1"], servers: ["c1"], detectors: ["c1", "s1"] }),
      ["детекторы", "детекторы домена"],
    ],
    [
      "новый распознаватель",
      [made("recognizer.ext", "r9"), ...tree({ detectors: ["s1", "d"] })],
      ["детекторы", "детекторы домена"],
    ],
    // Своих хранилищ и детекторов событие не называет: прочитаны и они, если выбран домен
    ["сервер из другого домена", [edited("server", "s9")], ["серверы", "хранилища домена", "детекторы домена"]],
    ["правка камеры", tree({ folders: ["f1"], servers: ["s1"], detectors: ["s1", "d"] }), []],
    ["правка камеры без сервера", tree({ folders: ["f1"], servers: ["d"] }), []],
    ["состояние сервера", [edited("server", "s9", { payload: { status: true } })], []],
  ])("числа срезов: %s — прочитано только то, что могло измениться", async (_, events, expected) => {
    const { client, live } = setup([]);
    const kind = (code: string, ...profiles: string[]) => ({ kind: code, implements: profiles });
    client.setQueryData(["kinds"], {
      list: {
        items: [
          kind("server", "vms.server/1"),
          kind("archive.local", "vms.archive/1"),
          kind("det", "vms.detector/1"),
          kind("recognizer.ext"),
        ],
      },
    });
    client.setQueryData(["units", "domains"], [unit("d", { kind: "domain" })]);
    const lists: Record<string, [string, object, number?]> = {
      серверы: ["s1", { implements: "vms.server/1" }],
      хранилища: ["a1", { implements: "vms.archive/1" }],
      "хранилища домена": ["a1", { implements: "vms.archive/1", domainId: "d" }],
      детекторы: ["t1", { kind: "det,recognizer.ext" }],
      "детекторы домена": ["t1", { kind: "det,recognizer.ext", domainId: "d" }],
      // На кнопке «1000+»: новый детектор её не изменит
      "детекторы сверх предела": ["t1", { kind: "det,recognizer.ext" }, 0],
      // Не для чисел: порты поворотной камеры, родитель в мастере СКУД
      порты: ["s1", { kind: "server" }],
      родители: ["p1", { kind: "acfa", domainId: "d" }],
    };
    const read: string[] = [];
    for (const [name, [uid, params, max = 1000]] of Object.entries(lists))
      new QueryObserver(client, {
        queryKey: ["units", "first", params, max],
        queryFn: () => {
          read.push(name);
          return Promise.resolve([unit(uid)]);
        },
      }).subscribe(() => undefined);
    await vi.runAllTimersAsync();
    read.length = 0;
    events.forEach(live.push);
    await vi.runAllTimersAsync();
    expect(read).toEqual(expected);
  });

  test("хранилище удалили, пока читали список с ним: в числе его нет", async () => {
    const { client, live } = setup([]);
    const server = [unit("a1"), unit("a2")];
    const list = { queryKey: ["units", "first", { implements: "vms.archive/1" }, 1000] };
    const queryFn = async () => {
      const was = [...server];
      await new Promise((done) => setTimeout(done, 300));
      return was;
    };
    new QueryObserver(client, { ...list, queryFn }).subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(100);
    server.pop();
    live.push(event("entity.deleted", { kind: "archive.local", entityId: "a2" }));
    await vi.runAllTimersAsync();
    expect(client.getQueryData(list.queryKey)).toHaveLength(1);
  });

  test("объект правят чередой, пока список читают: прежнее имя в строку не возвращается", async () => {
    const { client, live, readUnits } = setup([]);
    let version = 1;
    const now = () => [unit("d0", { version: `v${version}` })];
    readUnits.mockImplementation(() => Promise.resolve(now()));
    const list = {
      queryKey: ["units", "first", { kind: "det" }, 1000],
      queryFn: async () => {
        const was = now();
        await new Promise((done) => setTimeout(done, 300));
        return was;
      },
    };
    const shown: unknown[] = [];
    new QueryObserver(client, list).subscribe(({ data }) => {
      const seen = data?.[0]?.version;
      if (seen !== shown.at(-1)) shown.push(seen);
    });
    await vi.runAllTimersAsync();
    for (version = 2; version <= 4; version++) {
      live.push(event("entity.changed", { kind: "camera", entityId: "d0", version: `v${version}` }));
      await vi.advanceTimersByTimeAsync(150);
    }
    version = 4;
    await vi.runAllTimersAsync();
    expect(shown).toEqual(["v1", "v2", "v3", "v4"]);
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
