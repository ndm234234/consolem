import { InfiniteQueryObserver, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GetTreeChildren200, StreamMessage, TreeNode, Unit } from "../api/gen/contract.schemas";
import { ConsoleQueryClient } from "../api/queryClient";
import { createLiveUpdates } from "./liveUpdates";
import { branchKey, branchQuery, unitKey, unitNode, type BranchRef } from "./queries";

// Прямые запросы — только у «Служб»: что сейчас на серверах, которые назвало событие
const api = vi.hoisted(() => ({ listUnits: vi.fn(() => Promise.resolve({ items: [] })) }));
vi.mock("../api/gen/contract", async (load) => ({ ...(await load<object>()), ...api }));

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

// Домен сервера до события и после: s7 ушёл из d, s9 пришёл в него, s6 до события консоль не видела
const WAS: Record<string, string> = { s1: "d", s7: "d", s8: "d8", s9: "d8" };
const NOW: Record<string, string> = { s1: "d", s7: "d9", s8: "d8", s9: "d", s6: "d" };
const readNow = (uids: string[]) => Promise.resolve(uids.map((uid) => unit(uid, { domainId: NOW[uid] ?? "d" })));
const allServers = () => Object.entries(WAS).map(([uid, domainId]) => unit(uid, { domainId }));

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
    [
      "сервер из другого домена",
      [edited("server", "s9")],
      ["серверы", "хранилища домена", "детекторы домена", "родители"],
    ],
    ["сервер переименовали", [edited("server", "s1")], ["серверы", "порты"]],
    ["правка камеры", tree({ folders: ["f1"], servers: ["s1"], detectors: ["s1", "d"] }), []],
    ["правка камеры без сервера", tree({ folders: ["f1"], servers: ["d"] }), []],
    ["состояние сервера", [edited("server", "s9", { payload: { status: true } })], []],
  ])("числа срезов: %s — прочитано только то, что могло измениться", async (_, events, expected) => {
    const { client, live, readUnits } = setup([]);
    readUnits.mockImplementation(readNow);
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
          return Promise.resolve([unit(uid, { domainId: "d" })]);
        },
      }).subscribe(() => undefined);
    await vi.runAllTimersAsync();
    read.length = 0;
    events.forEach(live.push);
    await vi.runAllTimersAsync();
    expect(read).toEqual(expected);
  });

  // Верх дерева и группы, которые собирает сама консоль, tree.changed не называет, списки мест — тоже. Назвали домен или
  // его сервер — группы домена перечитаны (liveGroups.ts). Лишнее чтение — запрос у каждого открытого окна
  const gone = (kind: string, entityId: string) => event("entity.deleted", { kind, entityId });
  test.each<[string, StreamMessage[], string[]]>([
    ["новый домен", [made("domain", "d9")], ["верх", "выбор домена"]],
    ["домен удалили", [gone("domain", "d")], ["верх", "выбор домена"]],
    ["домен переименовали", [edited("domain", "d")], ["выбор домена"]],
    ["папка в папке", [made("folder", "f9"), ...tree({ folders: ["f1"] })], ["ветка папки", "папки"]],
    ["папку в папке переименовали", [edited("folder", "f1"), ...tree({ folders: ["f0"] })], ["папки"]],
    ["своя правка папки", [edited("folder", "f1", { version: "v2" })], []],
    ["папку в папке удалили", [gone("folder", "f2"), ...tree({ folders: ["f1"] })], ["ветка папки", "«Без папки»"]],
    [
      "папку домена удалили",
      [gone("folder", "f1"), ...tree({ folders: ["d"] })],
      ["ветка домена", "«Без папки»", "«Без записи»", "«Камеры без архива»", "папки"],
    ],
    [
      "новый сервер",
      [made("server", "s9"), ...tree({ servers: ["unalloc:d", "d"] })],
      [
        ...["«Нераспределённые»", "ветка домена по серверам", "серверы"],
        ...["«Без папки»", "«Без записи»", "«Камеры без архива»", "«Службы»"],
      ],
    ],
    // «Службы» целиком — запрос на каждый сервер домена: правка сервера их не читает
    [
      "сервер переименовали",
      [edited("server", "s1"), ...tree({ servers: ["d"] })],
      [
        ...["ветка домена по серверам", "«Нераспределённые»", "серверы"],
        ...["«Без папки»", "«Без записи»", "«Камеры без архива»"],
      ],
    ],
    ["сервер переименовали в другом домене", [edited("server", "s8"), ...tree({ servers: ["d8"] })], []],
    [
      "сервер ушёл в другой домен",
      [edited("server", "s7"), ...tree({ servers: ["d8", "d9"] })],
      ["«Без папки»", "«Без записи»", "«Камеры без архива»", "«Службы»", "папки", "серверы", "хранилища", "трекеры"],
    ],
    [
      "сервер пришёл из другого домена",
      [edited("server", "s9"), ...tree({ servers: ["d8", "d9"] })],
      ["«Без папки»", "«Без записи»", "«Камеры без архива»", "«Службы»", "папки", "серверы", "хранилища", "трекеры"],
    ],
    [
      "пришёл сервер, которого нет в списках",
      [edited("server", "s6")],
      ["«Без папки»", "«Без записи»", "«Камеры без архива»", "«Службы»", "папки", "серверы", "хранилища", "трекеры"],
    ],
    [
      "новое хранилище",
      [made("archive.local", "a9"), ...tree({ archives: ["s1"] })],
      ["хранилища", "«Без папки»", "«Без записи»", "«Камеры без архива»"],
    ],
    ["хранилище удалили", [gone("archive.local", "a1")], ["«Без записи»", "«Камеры без архива»", "хранилища"]],
    ["новая служба", [made("tracker", "t9")], ["«Службы»", "трекеры"]],
    ["новая камера в папке", [made("camera", "c9"), ...tree({ folders: ["f1"] })], ["ветка папки"]],
    [
      "правка камеры",
      tree({ folders: ["f1"], servers: ["s1"], detectors: ["s1", "d"] }),
      ["ветка папки", "«Без папки»", "«Без записи»", "«Камеры без архива»"],
    ],
    ["состояние сервера", [edited("server", "s1", { version: "v2", payload: { status: true } })], []],
    ["состояние незнакомого сервера", [edited("server", "s9", { payload: { status: true } })], []],
  ])("дерево и списки мест: %s — прочитано только изменившееся", async (_, events, expected) => {
    const { client, live, readUnits } = setup([]);
    readUnits.mockImplementation(readNow);
    client.setQueryData(["units", "first", { implements: "vms.server/1" }, 1000], allServers());
    const kind = (code: string, ...profiles: string[]) => ({ kind: code, implements: profiles });
    client.setQueryData(["kinds"], {
      list: {
        items: [
          kind("domain", "core.domain/1"),
          kind("folder", "core.folder/1"),
          kind("server", "vms.server/1"),
          kind("archive.local", "vms.archive/1"),
          kind("tracker"),
          kind("camera", "vms.camera/1"),
        ],
      },
    });
    const read: string[] = [];
    const branches: [string, BranchRef, string[]][] = [
      ["верх", { layout: "folders", id: null }, ["d"]],
      ["ветка домена", { layout: "folders", id: "d" }, ["f1"]],
      ["ветка папки", { layout: "folders", id: "f1" }, ["c1"]],
      ["«Нераспределённые»", { layout: "servers", id: "unalloc:d" }, ["s2"]],
      ["ветка домена по серверам", { layout: "servers", id: "d" }, ["s1"]],
      ["«Без папки»", { layout: "folders", id: "nofolder:d", units: { domainId: "d", noFolder: true } }, ["c2"]],
      ["«Без записи»", { layout: "servers", id: "norec:d", units: { domainId: "d", noRecord: true } }, ["c3"]],
      [
        "«Камеры без архива»",
        { layout: "archives", id: "unlinked:d", units: { domainId: "d", noArchive: true } },
        ["c6"],
      ],
      [
        "«Службы»",
        { layout: "folders", id: "svcs:d", units: { domainId: "d", kind: "tracker" }, underServers: "spk" },
        ["t1"],
      ],
    ];
    for (const [name, ref, ids] of branches) {
      const queryFn = () => {
        read.push(name);
        const items = ids.map((id) => ({ ...node(id), kind: id === "d" ? "domain" : "camera" }));
        return Promise.resolve<GetTreeChildren200>({ items });
      };
      new InfiniteQueryObserver(client, { ...branchQuery(ref), queryFn }).subscribe(() => undefined);
    }
    const lists: [string, unknown[], string][] = [
      ["выбор домена", ["units", "domains"], "d"],
      ["папки", ["units", "all", { implements: "core.folder/1", domainId: "d" }], "f1"],
      ["серверы", ["units", "all", { implements: "vms.server/1", domainId: "d" }], "s1"],
      ["хранилища", ["units", "all", { implements: "vms.archive/1", domainId: "d" }], "a1"],
      ["трекеры", ["units", "all", { kind: "tracker", domainId: "d" }], "t1"],
      // Отбор сверх места: таких списков правило не касается
      ["камеры папки", ["units", "all", { folderId: "f2", kind: "camera" }], "c4"],
      ["все камеры", ["units", "all", { implements: "vms.camera/1" }], "c5"],
    ];
    for (const [name, queryKey, uid] of lists)
      new QueryObserver(client, {
        queryKey,
        queryFn: () => {
          read.push(name);
          return Promise.resolve([unit(uid)]);
        },
      }).subscribe(() => undefined);
    await vi.runAllTimersAsync();
    read.length = 0;
    events.forEach(live.push);
    await vi.runAllTimersAsync();
    expect(read.toSorted()).toEqual(expected.toSorted());
  });

  // Список серверов прочитали из-за другого события, когда сервер уже переехал: в нём новый домен
  test("сервер перенесли, а список серверов уже новый: группы обоих доменов всё равно прочитаны", async () => {
    const { client, live, readUnits } = setup([]);
    readUnits.mockImplementation(readNow);
    client.setQueryData(["kinds"], { list: { items: [{ kind: "server", implements: ["vms.server/1"] }] } });
    const list = ["units", "first", { implements: "vms.server/1" }, 1000];
    client.setQueryData(list, allServers());
    const read: string[] = [];
    for (const domainId of ["d", "d8", "d9"])
      new InfiniteQueryObserver(client, {
        ...branchQuery({ layout: "folders", id: `svcs:${domainId}`, units: { domainId }, underServers: "spk" }),
        queryFn: () => {
          read.push(domainId);
          return Promise.resolve<GetTreeChildren200>({ items: [] });
        },
      }).subscribe(() => undefined);
    await vi.runAllTimersAsync();
    read.length = 0;
    live.push(edited("server", "s1"));
    await vi.runAllTimersAsync();
    expect(read).toEqual([]);
    client.setQueryData(list, await readNow(Object.keys(WAS)));
    live.push(edited("server", "s7"));
    await vi.runAllTimersAsync();
    expect(read).toEqual(["d", "d9"]);
    live.push(edited("server", "s7", { version: "v4" }));
    await vi.runAllTimersAsync();
    expect(read).toHaveLength(2);
  });

  test("ветку удалённого объекта не читают: на сервере его уже нет", async () => {
    const { client, live, key } = setup(["c1"]);
    const queryFn = vi.fn(() => Promise.resolve<GetTreeChildren200>({ items: [] }));
    new InfiniteQueryObserver(client, { ...branchQuery({ layout: "folders", id: "d" }), queryFn }).subscribe(
      () => undefined,
    );
    await vi.runAllTimersAsync();
    queryFn.mockClear();
    [gone("domain", "d"), ...tree({ folders: ["d"] })].forEach(live.push);
    await vi.runAllTimersAsync();
    expect(queryFn).not.toHaveBeenCalled();
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  test.each<[string, unknown[]]>([
    ["числе на кнопке среза", ["units", "first", { implements: "vms.archive/1" }, 1000]],
    ["плитке домена", ["units", "all", { implements: "vms.archive/1", domainId: "d" }]],
  ])("хранилище удалили, пока читали список с ним: в %s его нет", async (_, queryKey) => {
    const { client, live } = setup([]);
    client.setQueryData(["kinds"], { list: { items: [{ kind: "archive.local", implements: ["vms.archive/1"] }] } });
    const server = [unit("a1"), unit("a2")];
    const queryFn = async () => {
      const was = [...server];
      await new Promise((done) => setTimeout(done, 300));
      return was;
    };
    new QueryObserver(client, { queryKey, queryFn }).subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(100);
    server.pop();
    live.push(event("entity.deleted", { kind: "archive.local", entityId: "a2" }));
    await vi.runAllTimersAsync();
    expect(client.getQueryData(queryKey)).toHaveLength(1);
  });

  test("объект удалили: таблица страницами с ним прочитана заново, без него — нет", async () => {
    const { client, live } = setup([]);
    const has = ["units", "contents", { folderId: "f1" }];
    const hasNot = ["units", "contents", { folderId: "f2" }];
    client.setQueryData(has, { pages: [{ items: [unit("c1"), unit("c2")] }], pageParams: [null] });
    client.setQueryData(hasNot, { pages: [{ items: [unit("c3")] }], pageParams: [null] });
    live.push(event("entity.deleted", { kind: "camera", entityId: "c2" }));
    await vi.runAllTimersAsync();
    expect(client.getQueryState(has)?.isInvalidated).toBe(true);
    expect(client.getQueryState(hasNot)?.isInvalidated).toBe(false);
  });

  test("вложенную папку удалили: таблица «со всеми вложенными» прочитана заново, другой папки — нет", async () => {
    const { client, live } = setup([]);
    const page = (id: string, at: string) => ({
      pages: [{ found: [{ node: node(id), at }], folders: [at] }],
      pageParams: [null],
    });
    client.setQueryData(["units", "nested", "f1"], page("c1", "f2"));
    client.setQueryData(["units", "nested", "f5"], page("c2", "f5"));
    live.push(gone("folder", "f2"));
    await vi.runAllTimersAsync();
    expect(client.getQueryState(["units", "nested", "f1"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["units", "nested", "f5"])?.isInvalidated).toBe(false);
  });

  // Закрытую ветку прочитают, когда откроют, — по пометке «устарело»
  test("закрытую ветку пометили, а строку в ней или в другой ветке обновили: пометка остаётся", async () => {
    const { client, live, readUnits } = setup(["c1"]);
    const branch = (id: string) => ["tree", "folders", id];
    client.setQueryData(branch("f1"), { pages: [{ items: [node("c1"), node("c2")] }], pageParams: [null] });
    client.setQueryData(branch("f2"), { pages: [{ items: [node("c3")] }], pageParams: [null] });
    live.push(event("tree.changed", { layout: "folders", parentIds: ["f1", "f2"] }));
    await vi.runAllTimersAsync();
    readUnits.mockImplementation((uids) => Promise.resolve(uids.map((uid) => unit(uid, { name: "Новое имя" }))));
    live.push(edited("camera", "c1"));
    await vi.runAllTimersAsync();
    expect(JSON.stringify(client.getQueryData(branch("f1")))).toContain("Новое имя");
    for (const id of ["f1", "f2"]) expect(client.getQueryState(branch(id))?.isInvalidated).toBe(true);
  });

  test("строка группы, которую собирает консоль: приходит и свойство, которого раньше не было", async () => {
    const { client, live, readUnits } = setup([]);
    const query = branchQuery({ layout: "folders", id: "nofolder:d", units: { domainId: "d", noFolder: true } });
    new InfiniteQueryObserver(client, {
      ...query,
      queryFn: () => Promise.resolve<GetTreeChildren200>({ items: [unitNode(unit("c1"))] }),
    }).subscribe(() => undefined);
    await vi.runAllTimersAsync();
    readUnits.mockImplementation((uids) =>
      Promise.resolve(uids.map((uid) => unit(uid, { properties: { mac: "AC:CC:8E:01:02:03" } }))),
    );
    live.push(edited("camera", "c1"));
    await vi.runAllTimersAsync();
    const rows = client.getQueryData(query.queryKey)?.pages.flatMap((p) => p.items);
    expect(rows?.map((n) => n.unit?.brief)).toEqual([{ mac: "AC:CC:8E:01:02:03" }]);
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

  test("политику паролей изменил другой: перечитать её и справочник; своя правка уже пришла ответом", async () => {
    const { client, live } = setup(["c1"]);
    const keys = [["access", "policy"], ["reference"]];
    const stale = () => keys.map((key) => client.getQueryState(key)?.isInvalidated);
    client.setQueryData(["access", "policy"], { version: "v2" });
    client.setQueryData(["reference"], {});
    live.push(event("entity.changed", { kind: "accessPolicy", version: "v2" }));
    await vi.runAllTimersAsync();
    expect(stale()).toEqual([false, false]);
    live.push(event("entity.changed", { kind: "accessPolicy", version: "v3" }));
    await vi.runAllTimersAsync();
    expect(stale()).toEqual([true, true]);
  });

  test("stream.reset перечитывает открытое", async () => {
    const { client, key, live } = setup(["c1"]);
    live.push(event("stream.reset"));
    await vi.runAllTimersAsync();
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });
});
