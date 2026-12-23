import { InfiniteQueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ListUnitsParams, Unit } from "../api/gen/contract.schemas";
import { ConsoleQueryClient } from "../api/queryClient";
import { createLiveUpdates } from "./liveUpdates";
import { branchQuery, unitNode, type BranchRef } from "./queries";

const api = vi.hoisted(() => ({ listUnits: vi.fn() }));
vi.mock("../api/gen/contract", async (load) => ({ ...(await load<object>()), ...api }));

const unit = (uid: string, kind: string, parentId: string | null = null): Unit => ({
  uid,
  kind,
  name: uid,
  parentId,
  domainId: "d",
  version: "v1",
  properties: {},
});
/** Что сейчас на сервере; порядок — как в ответах */
let store: Unit[] = [];
/** Сколько идёт ответ, мс */
let takes = 0;
/** Запросы: о чём спросили и когда */
let asked: { of: string; at: number }[] = [];
const names = () => asked.map((a) => a.of);
const as = (uid: string, now: Unit) => (u: Unit) => (u.uid === uid ? now : u);

/** GET /units: сервер, служба или камера — по отбору, страницами */
async function answer({ implements: profile, kind, parentId, noFolder, cursor, limit = 1000 }: ListUnitsParams) {
  asked.push({ of: parentId ?? (profile ? "серверы" : "область"), at: Date.now() });
  if (takes) await new Promise((done) => setTimeout(done, takes));
  const kinds = profile ? ["server"] : noFolder ? ["camera"] : (kind?.split(",") ?? []);
  const found = store.filter((u) => kinds.includes(u.kind) && u.parentId === (parentId ?? null));
  const end = Number(cursor ?? 0) + limit;
  return { items: found.slice(end - limit, end), ...(end < found.length && { nextCursor: String(end) }) };
}

beforeEach(() => {
  vi.useFakeTimers();
  takes = 0;
  asked = [];
  store = [
    ...["s1", "s2", "s3"].map((uid) => unit(uid, "server")),
    unit("mail", "email"),
    unit("spk1", "spk", "s1"),
    unit("spk2", "spk", "s2"),
    ...["c1", "c2"].map((uid) => unit(uid, "camera")),
  ];
  api.listUnits.mockImplementation(answer);
});
afterEach(() => void vi.useRealTimers());

const FREE: BranchRef = { layout: "folders", id: "nofolder:d", units: { domainId: "d", noFolder: true } };
const SERVICES: BranchRef = {
  layout: "folders",
  id: "svcs:d",
  units: { domainId: "d", kind: "email" },
  underServers: "spk",
};
/** Открытая группа и поток; listed — список серверов уже прочитан */
async function setup(ref: BranchRef, listed = true) {
  const client = new ConsoleQueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["kinds"], {
    list: {
      items: [
        { kind: "server", implements: ["vms.server/1"] },
        { kind: "agent", capabilities: ["folders"] },
      ],
    },
  });
  const readServers = () =>
    client.setQueryData(
      ["units", "first", { implements: "vms.server/1" }, 1000],
      [...store.filter((u) => u.kind === "server"), { ...unit("s8", "server"), domainId: "d8" }],
    );
  if (listed) readServers();
  const live = createLiveUpdates({ client, readUnits: () => Promise.resolve([]), idsMax: 200 });
  const observer = new InfiniteQueryObserver(client, branchQuery(ref));
  const open = () => observer.subscribe(() => undefined);
  const close = open();
  await vi.runAllTimersAsync();
  asked = [];
  const rows = () => client.getQueryData(branchQuery(ref).queryKey)?.pages.flatMap((p) => p.items.map((n) => n.id));
  /** Событие «ветки изменились» в раскладке серверов */
  const touch = (...parentIds: string[]) =>
    live.push({ id: "1", at: "", type: "tree.changed", layout: "servers", parentIds });
  return { client, live, observer, open, close, rows, touch };
}
/** Серверов — сколько сказано, на каждом — по десять служб: две сотни — страница */
const crowd = (servers: number) =>
  Array.from({ length: servers }, (_, i) => `s${String(i + 1)}`).flatMap((uid) => [
    unit(uid, "server"),
    ...Array.from({ length: 10 }, (_, i) => unit(`${uid}-spk${String(i)}`, "spk", uid)),
  ]);

describe("группы, которые собирает консоль", () => {
  test("«Службы»: на сервере изменилось что-то другое — спросили область и этот сервер, группу не читали", async () => {
    const { rows, touch } = await setup(SERVICES);
    touch("s2");
    await vi.runAllTimersAsync();
    expect(names()).toEqual(["область", "s2"]);
    expect(rows()).toEqual(["mail", "spk1", "spk2"]);
  });

  test.each<[string, () => void, string[]]>([
    ["новая служба", () => store.push(unit("spk3", "spk", "s3")), ["mail", "spk1", "spk2", "spk3"]],
    ["службу удалили", () => (store = store.filter((u) => u.uid !== "spk1")), ["mail", "spk2"]],
    ["служба без сервера", () => store.push(unit("sms", "email")), ["mail", "sms", "spk1", "spk2"]],
    ["одна вместо другой", () => (store = store.map(as("spk1", unit("spk9", "spk", "s1")))), ["mail", "spk9", "spk2"]],
  ])("«Службы»: %s — видна сразу", async (_, change, expected) => {
    const { rows, touch } = await setup(SERVICES);
    change();
    touch("s1", "s3");
    await vi.advanceTimersByTimeAsync(200);
    expect(rows()).toEqual(expected);
  });

  test("«Службы»: службу переименовали, имя в строке уже новое — и место у неё новое", async () => {
    store.push(unit("spk3", "spk", "s1"));
    const { client, rows, touch } = await setup(SERVICES);
    expect(rows()).toEqual(["mail", "spk1", "spk3", "spk2"]);
    const renamed = { ...unit("spk1", "spk", "s1"), name: "яя" };
    store = [...store.filter((u) => u.uid !== "spk1"), renamed];
    client.setQueryData(
      branchQuery(SERVICES).queryKey,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((n) => (n.id === "spk1" ? unitNode(renamed) : n)),
          })),
        },
    );
    touch("s1");
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["mail", "spk3", "spk1", "spk2"]);
  });

  test("«Службы»: прочитана одна страница — изменения на остальных серверах группу не читают", async () => {
    store = crowd(30);
    const { rows, touch } = await setup(SERVICES);
    expect(rows()).toHaveLength(200);
    touch("s25", "s5");
    await vi.runAllTimersAsync();
    expect(names()).toEqual(["область", "s5"]);
  });

  test("«Службы»: прочитана одна страница, на её сервере новая служба — группу читают", async () => {
    store = crowd(30);
    const { rows, touch } = await setup(SERVICES);
    store.push(unit("новая", "spk", "s5"));
    touch("s5");
    await vi.runAllTimersAsync();
    expect(rows()).toContain("новая");
  });

  test("«Службы»: служб без сервера больше страницы — чужое изменение группу не читает", async () => {
    store = [...crowd(1), ...Array.from({ length: 250 }, (_, i) => unit(`mail${String(i)}`, "email"))];
    const { rows, touch } = await setup(SERVICES);
    expect(rows()).toHaveLength(200);
    touch("s1");
    await vi.runAllTimersAsync();
    expect(names()).toEqual(["область", "область"]);
  });

  test("«Службы»: меняется всё на 60 серверах — за раз спрашивают о двадцати, спросят обо всех", async () => {
    store = crowd(60).filter((u) => !u.uid.includes("-") || u.uid.endsWith("-spk0"));
    const { touch } = await setup(SERVICES);
    const servers = store.flatMap((u) => (u.kind === "server" ? [u.uid] : []));
    for (let i = 0; i < 9; i++) {
      touch(...servers);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(names().filter((n) => n === "область")).toHaveLength(3);
    expect(new Set(names())).toEqual(new Set(["область", ...servers]));
    expect(asked).toHaveLength(63);
  });

  test("«Службы»: пока идёт пауза, назвали два сервера — спросили об обоих", async () => {
    const { rows, touch } = await setup(SERVICES);
    touch("s3");
    await vi.advanceTimersByTimeAsync(200);
    store.push(unit("spk4", "spk", "s1"));
    touch("s1");
    await vi.advanceTimersByTimeAsync(200);
    touch("s2");
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["mail", "spk1", "spk4", "spk2"]);
  });

  test("«Службы»: спросить о сервере не вышло — группу читают целиком", async () => {
    const { touch } = await setup(SERVICES);
    api.listUnits.mockRejectedValueOnce(new Error("нет связи"));
    touch("s1");
    await vi.runAllTimersAsync();
    expect(names()).toContain("серверы");
  });

  test("«Службы» не прочитались, а их и нет: после события ошибки нет", async () => {
    api.listUnits.mockRejectedValue(new Error("нет связи"));
    const { rows, touch } = await setup(SERVICES);
    expect(rows()).toBeUndefined();
    api.listUnits.mockImplementation(answer);
    store = store.filter((u) => u.kind === "server");
    touch("s1");
    await vi.runAllTimersAsync();
    expect(rows()).toEqual([]);
  });

  test("«Службы»: серверы в области другие — порядок служб, как у сервера", async () => {
    const { rows, touch } = await setup(SERVICES);
    store = [...store.filter((u) => u.uid !== "s1"), unit("s1", "server")];
    touch("d", "unalloc:d");
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["mail", "spk2", "spk1"]);
  });

  test("серверы ещё не прочитаны — группу читают: чей это сервер, неизвестно", async () => {
    const { rows, touch } = await setup(SERVICES, false);
    store.push(unit("spk3", "spk", "s3"));
    touch("s3");
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["mail", "spk1", "spk2", "spk3"]);
  });

  test("изменилось в другой области — группу не читают", async () => {
    const { touch } = await setup(FREE);
    touch("s8", "d8", "unalloc:d8");
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
  });

  test("область удалили — её группу не читают", async () => {
    const { live, touch } = await setup(FREE);
    live.push({ id: "1", at: "", type: "entity.deleted", kind: "domain", entityId: "d" });
    touch("d");
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
  });

  test("объект группы удалили, а ветку не назвали: его в группе нет", async () => {
    const { live, rows } = await setup(SERVICES);
    store = store.filter((u) => u.uid !== "mail");
    live.push({ id: "1", at: "", type: "entity.deleted", kind: "email", entityId: "mail" });
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["spk1", "spk2"]);
    expect(names().filter((n) => n === "серверы")).toHaveLength(1);
  });

  test("события каждую секунду: открытую группу читают раз в 3 секунды, последнее изменение в ней есть", async () => {
    const { rows, touch } = await setup(FREE);
    for (let i = 0; i < 60; i++) {
      store.push(unit(`новая ${String(i)}`, "camera"));
      touch("s1");
      await vi.advanceTimersByTimeAsync(1000);
    }
    await vi.runAllTimersAsync();
    expect(rows()?.at(-1)).toBe("новая 59");
    const pauses = asked.slice(1).map((a, i) => a.at - (asked[i]?.at ?? 0));
    expect(Math.min(...pauses)).toBeGreaterThanOrEqual(3000);
    expect(asked.length).toBeGreaterThan(15);
  });

  test("изменилось снова, когда пауза давно прошла, — читают снова", async () => {
    const { rows, touch } = await setup(FREE);
    touch("s1");
    await vi.runAllTimersAsync();
    store.push(unit("c3", "camera"));
    touch("s1");
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["c1", "c2", "c3"]);
  });

  test("группу читают две секунды — следующее чтение не раньше, чем через двадцать", async () => {
    const { touch } = await setup(FREE);
    takes = 2000;
    for (let i = 0; i < 60; i++) {
      touch("s1");
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(asked).toHaveLength(3);
  });

  test("изменилось посреди чтения — его дочитывают и читают ещё раз", async () => {
    const { client, rows, touch } = await setup(FREE);
    takes = 1000;
    void client.invalidateQueries({ queryKey: branchQuery(FREE).queryKey });
    await vi.advanceTimersByTimeAsync(200);
    store.push(unit("c3", "camera"));
    await vi.advanceTimersByTimeAsync(300);
    touch("s1");
    await vi.advanceTimersByTimeAsync(600);
    expect(rows()).toEqual(["c1", "c2", "c3"]);
    expect(asked).toHaveLength(2);
    await vi.runAllTimersAsync();
    expect(asked).toHaveLength(2);
  });

  test("посреди чтения нажали «Показать ещё» — страниц больше, и новая камера на первой есть", async () => {
    store.push(...Array.from({ length: 250 }, (_, i) => unit(`ещё ${String(i)}`, "camera")));
    const { observer, rows, touch } = await setup(FREE);
    expect(rows()).toHaveLength(200);
    takes = 1000;
    store.unshift(unit("новая", "camera"));
    touch("s1");
    await vi.advanceTimersByTimeAsync(500);
    void observer.fetchNextPage();
    await vi.runAllTimersAsync();
    expect(rows()).toHaveLength(253);
    expect(rows()?.[0]).toBe("новая");
  });

  test("компьютер уснул посреди чтения — следующее чтение не позже, чем через полминуты", async () => {
    const { rows, touch } = await setup(FREE);
    takes = 1000;
    touch("s1");
    await vi.advanceTimersByTimeAsync(500);
    vi.setSystemTime(Date.now() + 8 * 3600_000);
    await vi.advanceTimersByTimeAsync(1000);
    store.push(unit("c3", "camera"));
    touch("s1");
    await vi.advanceTimersByTimeAsync(31_000);
    expect(rows()).toEqual(["c1", "c2", "c3"]);
  });

  test.each<[string, BranchRef, Unit, string[]]>([
    ["«Без папки»", FREE, unit("c3", "camera"), ["c1", "c2", "c3"]],
    ["«Службы»", SERVICES, unit("spk3", "spk", "s3"), ["mail", "spk1", "spk2", "spk3"]],
  ])("закрытую группу %s не читают; открыли — прочитали", async (_, ref, added, expected) => {
    const { open, close, rows, touch } = await setup(ref);
    close();
    store.push(added);
    touch("s3");
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
    open();
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(expected);
  });

  test("закрыли во время паузы, потом изменилось — открыли: прочитали, паузу не ждут", async () => {
    const { open, close, rows, touch } = await setup(FREE);
    touch("s1");
    await vi.advanceTimersByTimeAsync(200);
    close();
    store.push(unit("c3", "camera"));
    touch("s1");
    await vi.advanceTimersByTimeAsync(200);
    open();
    await vi.advanceTimersByTimeAsync(200);
    expect(rows()).toEqual(["c1", "c2", "c3"]);
  });

  test("изменилось во время паузы, и группу закрыли — больше ни о чём не спрашивают", async () => {
    const { close, touch } = await setup(SERVICES);
    touch("s1");
    await vi.advanceTimersByTimeAsync(200);
    touch("s2");
    await vi.advanceTimersByTimeAsync(200);
    close();
    await vi.runAllTimersAsync();
    expect(names()).toEqual(["область", "s1"]);
  });

  test("закрыли, событие не пришло — открыли: прочитали", async () => {
    const { open, close, rows } = await setup(SERVICES);
    close();
    store.push(unit("sms", "email"));
    open();
    await vi.runAllTimersAsync();
    expect(rows()).toEqual(["mail", "sms", "spk1", "spk2"]);
  });

  test("система без серверов: изменилось в папке — группу не читают", async () => {
    const { client, touch } = await setup(FREE, false);
    client.setQueryData(["kinds"], { list: { items: [{ kind: "agent", capabilities: ["folders"] }] } });
    touch("папка");
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
  });

  test("система без серверов: объект без папки назовёт только его событие", async () => {
    const { live } = await setup(FREE);
    live.push({ id: "1", at: "", type: "entity.changed", kind: "agent", entityId: "a1" });
    await vi.runAllTimersAsync();
    expect(names()).toEqual(["область"]);
  });

  test.each([
    ["между чтениями", 0],
    ["посреди чтения", 1000],
  ])("поток остановили %s — чтений больше нет", async (_, ms) => {
    const { live, touch } = await setup(FREE);
    takes = ms;
    touch("s1");
    await vi.advanceTimersByTimeAsync(200);
    touch("s1");
    await vi.advanceTimersByTimeAsync(200);
    live.stop();
    await vi.runAllTimersAsync();
    expect(asked).toHaveLength(1);
  });
});
