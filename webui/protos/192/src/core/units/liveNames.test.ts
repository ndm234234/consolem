import { QueryObserver, type QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { StreamMessage } from "../api/gen/contract.schemas";
import { ConsoleQueryClient } from "../api/queryClient";
import { namedOnScreen, namesKey } from "./liveNames";
import { createLiveUpdates } from "./liveUpdates";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Имена камеры, регистратора и сервера; правило со своей папкой; путь к камере c1; хранилища домена */
const NAMES: [QueryKey, unknown] = [
  namesKey(["c1", "nvr", "s1"]),
  [
    ["c1", "Вход", "camera"],
    ["nvr", "Регистратор", "ipsrv"],
    ["s1", "Сервер", "server"],
  ],
];
const RULES: [QueryKey, unknown] = [
  ["names", "rules", ["c2"]],
  {
    found: new Map([
      ["c2", { name: "Выход", kind: "camera" }],
      ["f1", { name: "Папка", kind: "folder" }],
    ]),
    missing: new Set(),
  },
];
const DETECTORS: [QueryKey, unknown] = [["names", "detectors", ["det"]], [{ uid: "det", kind: "det", name: "Дым" }]];
const PLAN: [QueryKey, unknown] = [["names", "assist", "p1"], [["c1", { uid: "c1", kind: "camera", name: "Вход" }]]];
const CAMERAS: [QueryKey, unknown] = [["units", "ids", ["c3"]], [{ uid: "c3", kind: "camera", properties: {} }]];
const PATH: [QueryKey, unknown] = [
  ["path", "folders", "c1"],
  {
    items: [
      {
        id: "c1",
        chains: [
          [
            { id: "f1", kind: "folder", name: "Папка" },
            { id: "c1", kind: "camera", name: "Вход" },
          ],
        ],
      },
    ],
  },
];
/** Карточка камеры, над чьим детектором открыт экран; регистраторы окна копирования; выбор в поле; датчики домена */
const CAMERA: [QueryKey, unknown] = [["unit", "c4"], { uid: "c4", kind: "camera", version: "v1", properties: {} }];
const OWNERS: [QueryKey, unknown] = [["owners", ["ch"]], new Map([["nvr", { uid: "nvr", kind: "ipsrv" }]])];
const REF: [QueryKey, unknown] = [["ref", { kinds: ["camera"] }, "d", ""], [{ uid: "c5", kind: "camera" }]];
const INPUTS: [QueryKey, unknown] = [["units", "inputs", "d"], [{ unit: { uid: "i1" }, owner: { uid: "c1" } }]];
/** Поиск в дереве: камера c6 найдена в папке f6 */
const FOUND: [QueryKey, unknown] = [
  ["units", "found", "all", "folders", null, {}],
  {
    pages: [{ nodes: [{ id: "c6" }], chains: [["c6", [[{ id: "f6" }, { id: "c6" }]]]], next: null }],
    pageParams: [null],
  },
];
const ARCHIVES: [QueryKey, unknown] = [["archives", "d"], { items: [] }];

function setup(...open: [QueryKey, unknown][]) {
  const client = new ConsoleQueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  client.setQueryData(["kinds"], {
    list: {
      items: [
        { kind: "server", implements: ["vms.server/1"] },
        { kind: "folder", implements: ["core.folder/1"] },
        { kind: "camera", implements: ["vms.camera/1"] },
        { kind: "archive", implements: ["vms.archive/1"] },
      ],
    },
  });
  const reads: QueryKey[] = [];
  for (const [queryKey, data] of open) {
    client.setQueryData(queryKey, data);
    const queryFn = () => {
      reads.push(queryKey);
      return Promise.resolve(data);
    };
    new QueryObserver(client, { queryKey, queryFn }).subscribe(() => undefined);
  }
  const readUnits = (ids: string[]) => {
    reads.push(ids);
    return Promise.resolve([]);
  };
  const live = createLiveUpdates({ client, readUnits, idsMax: 200 });
  const event = async (type: StreamMessage["type"], rest: Partial<StreamMessage>) => {
    live.push({ id: "1", at: "", type, ...rest });
    await vi.advanceTimersByTimeAsync(200);
  };
  return { client, reads, event };
}
const changed = (entityId: string, kind: string) => ({ entityId, kind, version: "v2" });

describe("имена других объектов", () => {
  test.each<[string, [QueryKey, unknown], string, string]>([
    ["список имён", NAMES, "nvr", "ipsrv"],
    ["объекты правила", RULES, "c2", "camera"],
    ["папка над объектом правила", RULES, "f1", "folder"],
    ["путь: папка над объектом", PATH, "f1", "folder"],
    ["путь: сам объект", PATH, "c1", "camera"],
    ["хранилища домена", ARCHIVES, "a1", "archive"],
    ["камеры трекера", CAMERAS, "c3", "camera"],
    ["регистраторы в окне копирования", OWNERS, "nvr", "ipsrv"],
    ["выбор в поле", REF, "c5", "camera"],
    ["папка над найденным в дереве", FOUND, "f6", "folder"],
  ])("%s: объект переименовали — читаем снова, чужой — нет", async (_, query, uid, kind) => {
    const { reads, event } = setup(query);
    await event("entity.changed", changed("other", "camera"));
    expect(reads).toEqual([]);
    await event("entity.changed", changed(uid, kind));
    expect(reads).toEqual([query[0]]);
  });

  test("состояние — не правка: имён не читаем", async () => {
    const { reads, event } = setup(NAMES, PATH, ARCHIVES, CAMERAS, REF);
    await event("entity.changed", { ...changed("c1", "camera"), payload: { status: true } });
    await event("entity.changed", { ...changed("a1", "archive"), payload: { status: true } });
    await event("entity.changed", { ...changed("c3", "camera"), payload: { status: true } });
    await event("entity.changed", { ...changed("c5", "camera"), payload: { status: true } });
    expect(reads).toEqual([]);
  });

  test("о камере датчика говорит только дерево: группу «Входы» читаем снова", async () => {
    const { reads, event } = setup(INPUTS);
    for (let i = 0; i < 10; i++) await event("tree.changed", { layout: "servers", parentIds: ["s1"] });
    expect(reads).toEqual([INPUTS[0]]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(reads).toHaveLength(2);
  });

  test.each<[string, [QueryKey, unknown], string, string]>([
    ["список имён", NAMES, "nvr", "ipsrv"],
    ["камеры трекера", CAMERAS, "c3", "camera"],
  ])("%s: правок много — читаем не чаще раза в 3 с", async (_, query, uid, kind) => {
    const { reads, event } = setup(query);
    for (let i = 0; i < 10; i++) await event("entity.changed", changed(uid, kind));
    expect(reads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(reads).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reads).toHaveLength(2);
  });

  test("папку удалили — путь читаем снова; имена остаются: в отчёте об удалении они ещё нужны", async () => {
    const { reads, event } = setup(NAMES, PATH);
    await event("entity.deleted", { entityId: "f1", kind: "folder" });
    await event("entity.deleted", { entityId: "s1", kind: "server" });
    expect(reads).toEqual([PATH[0]]);
  });

  test("объект правила удалили — читаем снова: правилу нужен другой; удалили чужой — нет", async () => {
    const { reads, event } = setup(RULES);
    await event("entity.deleted", { entityId: "other", kind: "camera" });
    expect(reads).toEqual([]);
    await event("entity.deleted", { entityId: "c2", kind: "camera" });
    expect(reads).toEqual([RULES[0]]);
  });

  test("имена с закрытого экрана помечены: прочитаем, когда откроют", async () => {
    const { client, reads, event } = setup();
    client.setQueryData(...NAMES);
    await event("entity.changed", changed("nvr", "ipsrv"));
    expect(client.getQueryState(NAMES[0])?.isInvalidated).toBe(true);
    expect(reads).toEqual([]);
  });

  test("план ассистента хранит имена, с которыми его составили", async () => {
    const { reads, event } = setup(PLAN);
    await event("entity.changed", changed("c1", "camera"));
    expect(reads).toEqual([]);
  });

  test("наблюдаем устройства, чьи имена на экране, но не серверы и папки", () => {
    const channel = { id: "ch", kind: "channel", name: "Канал 1" };
    const recorder = { id: "nvr2", kind: "ipsrv", name: "Регистратор 2" };
    const inRecorder = [{ id: "ch", chains: [[{ id: "s1", kind: "server", name: "Сервер" }, recorder, channel]] }];
    const above: [QueryKey, unknown] = [["path", "servers", "ch"], { items: inRecorder }];
    const parts: [QueryKey, unknown][] = [
      [["unit", "s1", "serialPorts"], ["COM1"]],
      [["path", "above", "servers", ["ch"]], new Set(["s1"])],
    ];
    const { client } = setup(NAMES, RULES, DETECTORS, PLAN, CAMERAS, CAMERA, OWNERS, REF, above, ...parts);
    client.setQueryData(namesKey(["c9"]), [["c9", "С закрытого экрана", "camera"]]);
    expect(namedOnScreen(client).toSorted()).toEqual(["c1", "c2", "c3", "c4", "ch", "det", "nvr", "nvr", "nvr2"]);
  });
});
