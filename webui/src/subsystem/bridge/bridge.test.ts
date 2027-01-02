import { beforeEach, expect, test, vi } from "vitest";
import type { System } from "../../core/kinds/system";
import { drafts } from "../../core/draft/drafts";
import { ApiError } from "../../core/api/problem";
import type { Json, Owner } from "../messages";
import type { Question } from "./asking";
import { createBridge } from "./bridge";
import type { BridgeContext } from "./context";

// Сервер: own — объект страницы, child — его потомок, other — чужой
const PARENTS: Record<string, string | null> = { own: "root", child: "own", other: "root", root: null };
const sent = vi.hoisted(() => [] as { method: string; path: string; body: unknown }[]);
vi.mock("../../core/api/send", () => {
  const request = (method: string, path: string, body: unknown) => {
    sent.push({ method, path, body });
    const uid = /^\/units\/([^/?]+)$/.exec(path)?.[1];
    if (uid && !(uid in PARENTS)) return Promise.reject(new ApiError(404, null));
    if (uid) return Promise.resolve({ status: 200, headers: { etag: '"1"' }, body: unit(uid) });
    if (path.startsWith("/units?ids="))
      return Promise.resolve({ status: 200, headers: {}, body: { items: [unit("other")] } });
    if (path.startsWith("/units?")) return Promise.resolve({ status: 200, headers: {}, body: { items: [], total: 0 } });
    if (path.endsWith("/actions/LONG")) return Promise.resolve({ status: 202, headers: {}, body: { id: "op1" } });
    return Promise.resolve({ status: 200, headers: {}, body: {} });
  };
  return {
    request,
    send: async (url: string, o: { method: string }) => (await request(o.method, url, undefined)).body,
  };
});
const unit = (uid: string) => ({ uid, kind: "k", name: uid, parentId: PARENTS[uid], version: "7", properties: {} });

const ACTIONS = ["ARM", "LONG"].map((id) => ({ id, label: { text: id }, execution: "instant" }));
const system = {
  can: (op: string) => op !== "stopDiscovery",
  kinds: new Map([["k", { actions: [...ACTIONS, { ...ACTIONS[0], id: "WIPE", confirm: { typeCount: true } }] }]]),
  limits: { watchMax: 3, idsMax: 50 },
  trees: [{ id: "hw", layouts: [], slices: ["all"] }],
} as unknown as System;

const OWN: Owner = { uid: "own", section: null, label: "" };
function bridge(more: Partial<BridgeContext> = {}, agree = true) {
  const asked: Question[] = [];
  const results: Json[] = [];
  const events: Json[] = [];
  const went: string[] = [];
  let watched: string[] = [];
  const ctx: BridgeContext = {
    owner: OWN,
    readOnly: false,
    system: () => system,
    t: (key) => key,
    text: (text) => text?.text ?? "",
    asking: {
      ask: (q) => {
        asked.push(q);
        return Promise.resolve(agree);
      },
      unmute: () => undefined,
    },
    hidden: () => false,
    closed: () => false,
    ...more,
  };
  const b = createBridge(ctx, {
    post: (type, data) => (type === "event" ? events : results).push(data),
    watch: (ids) => {
      watched = ids;
    },
    go: (uid) => went.push(uid),
  });
  let id = 0;
  const say = async (type: string, data: Json) => {
    const count = results.length;
    b.on[type]?.({ type, id: String(++id), ...data });
    await vi.waitFor(() => {
      expect(results.length).toBeGreaterThan(count);
    });
    return results.at(-1) ?? {};
  };
  const call = (op: string, params: Json = {}, body?: unknown) => say("call", { op, params, body });
  return { ...b, say, call, asked, events, went, results, watched: () => watched };
}
const no = (code: string, field?: string) => ({
  ok: false,
  status: 0,
  problem: { code, ...(field && { field }) },
});
const commands = () => sent.filter((r) => r.path.includes("/actions/"));

beforeEach(() => {
  sent.length = 0;
  drafts.setState({ drafts: {}, errors: {}, steps: {} });
});

test("read: ответ сервера как есть; чего нет у системы или у моста — отказ без запроса", async () => {
  const b = bridge();
  expect(await b.call("getUnit", { uid: "own" })).toMatchObject({ ok: true, status: 200, etag: '"1"' });
  expect(await b.call("getUnit", { uid: "none" })).toMatchObject({ ok: false, status: 404 });
  sent.length = 0;
  expect(await b.call("stopDiscovery", { uid: "own" })).toMatchObject(no("NOT_SUPPORTED"));
  expect(await b.call("applyAccess")).toMatchObject(no("NOT_SUPPORTED"));
  expect(await b.call("constructor")).toMatchObject(no("NOT_SUPPORTED"));
  expect(sent).toEqual([]);
});

test("команда своему объекту и потомку — сразу, чужому — с вопросом консоли", async () => {
  const b = bridge();
  await b.call("runUnitAction", { uid: "own", action: "ARM" });
  await b.call("runUnitAction", { uid: "child", action: "ARM" });
  expect(b.asked).toEqual([]);
  await b.call("runUnitAction", { uid: "other", action: "ARM" });
  await b.call("runKindAction", { kind: "k", action: "ARM" });
  await b.call("startDiscovery", { uid: "other" });
  expect(b.asked.map((q) => q.text)).toEqual(["page.ask.foreign", "page.ask.foreign", "page.ask.foreign"]);
});

test("свой вопрос команды страница не обходит; отказ — команда не уходит", async () => {
  const b = bridge({}, false);
  expect(await b.call("runUnitAction", { uid: "own", action: "WIPE" })).toMatchObject(no("CANCELLED"));
  expect(b.asked[0]).toMatchObject({ count: 1 });
  expect(await b.call("runUnitAction", { uid: "own", action: "НЕТ" })).toMatchObject(no("UPSTREAM_UNAVAILABLE"));
  expect(commands()).toEqual([]);
});

test("рамка закрылась, пока консоль спрашивала, — команда не уходит", async () => {
  let closed = false;
  const asking = {
    ask: () => {
      closed = true;
      return Promise.resolve(true);
    },
    unmute: () => undefined,
  };
  const b = bridge({ asking, closed: () => closed });
  expect(await b.call("runUnitAction", { uid: "other", action: "ARM" })).toMatchObject(no("CANCELLED"));
  expect(commands()).toEqual([]);
});

test("отменить можно только операцию, которую запустила эта рамка", async () => {
  const b = bridge();
  const cancel = () => b.call("cancelOperation", { operationId: "op1" });
  expect(await cancel()).toMatchObject(no("NOT_SUPPORTED", "/params/operationId"));
  await b.call("runUnitAction", { uid: "own", action: "LONG" });
  expect(await cancel()).toMatchObject({ ok: true });
});

test("журнал — только своего объекта и без аудита", async () => {
  const b = bridge();
  await b.call("listJournal");
  expect(sent.at(-1)?.path).toBe("/journal?category=alarm%2Cinfo&deviceId=own");
  expect(await b.call("listJournal", { deviceId: "other" })).toMatchObject(no("NOT_SUPPORTED", "/params/deviceId"));
  expect(await b.call("listJournal", { category: "info,audit" })).toMatchObject(
    no("NOT_SUPPORTED", "/params/category"),
  );
});

test("скрытая страница только читает", async () => {
  const b = bridge({ hidden: () => true });
  expect(await b.call("getUnit", { uid: "own" })).toMatchObject({ ok: true });
  expect(await b.call("runUnitAction", { uid: "own", action: "ARM" })).toMatchObject(no("BUSY"));
  expect(await b.call("deleteUnit", { uid: "child" })).toMatchObject(no("BUSY"));
  expect(await b.say("confirm", { title: "a", text: "" })).toMatchObject(no("BUSY"));
  expect(await b.say("navigate", { uid: "own" })).toMatchObject(no("BUSY"));
});

test("draft: шаг — в черновик с версией объекта; удаление — после вопроса консоли с числом", async () => {
  const b = bridge();
  expect(await b.call("deleteUnit", { uid: "child" })).toMatchObject({
    ok: true,
    status: 202,
    body: { drafted: true, step: 1 },
  });
  expect(b.asked[0]).toMatchObject({ count: 1, danger: true });
  expect(await b.call("patchUnit", { uid: "other" }, { name: "Н" })).toMatchObject({ body: { step: 2 } });
  const steps = drafts.getState().steps["own"];
  expect(steps?.map((s) => [s.item, s.version])).toEqual([
    [{ uid: "child", delete: true }, "7"],
    [{ uid: "other", patch: { name: "Н" } }, "7"],
  ]);
  expect(sent.every((r) => r.method === "GET")).toBe(true);
});

test("draft: отказ в вопросе и страница только для просмотра — черновик пуст", async () => {
  expect(await bridge({}, false).call("deleteUnit", { uid: "child" })).toMatchObject(no("CANCELLED"));
  const viewer = bridge({ readOnly: true });
  expect(await viewer.call("deleteUnit", { uid: "child" })).toMatchObject(no("PERMISSION_DENIED"));
  expect(viewer.info()["ops"]).not.toHaveProperty("deleteUnit");
  expect(drafts.getState().steps).toEqual({});
});

test("страница раздела: без черновика и журнала, любая команда — с вопросом", async () => {
  const b = bridge({ owner: { uid: null, section: "q", label: "" } });
  expect(await b.call("deleteUnit", { uid: "child" })).toMatchObject(no("NOT_SUPPORTED"));
  expect(await b.call("listJournal")).toMatchObject(no("NOT_SUPPORTED"));
  await b.call("runUnitAction", { uid: "own", action: "ARM" });
  expect(b.asked[0]).toMatchObject({ text: "page.ask.section" });
  expect(b.info()["ops"]).not.toHaveProperty("listJournal");
});

test("в работе не больше восьми вызовов", async () => {
  const b = bridge();
  for (let i = 0; i < 9; i++) b.on["call"]?.({ type: "call", id: `c${i}`, op: "getUnit", params: { uid: "own" } });
  await vi.waitFor(() => {
    expect(b.results).toHaveLength(9);
  });
  expect(b.results.filter((r) => !r["ok"])).toMatchObject([{ id: "c8", ...no("BUSY") }]);
});

test("подписка: события своих объектов, пределы, отписка", async () => {
  const b = bridge();
  const message = (type: string, entityId?: string) =>
    ({ id: "1", at: "", type, ...(entityId && { entityId }) }) as never;
  expect(await b.say("subscribe", { entityIds: ["other"], types: ["entity.changed"] })).toMatchObject({
    ok: true,
    body: { sub: "1" },
  });
  expect(b.watched()).toEqual(["other"]);
  b.event(message("entity.changed", "other"));
  b.event(message("entity.deleted", "other"));
  b.event(message("entity.changed", "own"));
  b.event(message("stream.reset"));
  expect(b.events.map((e) => (e["message"] as Json)["type"])).toEqual(["entity.changed", "stream.reset"]);

  expect(await b.say("subscribe", { entityIds: ["none"] })).toMatchObject(no("NOT_FOUND", "/entityIds"));
  expect(await b.say("subscribe", { entityIds: ["a", "b"] })).toMatchObject(no("BUSY"));
  expect(await b.say("subscribe", { entityIds: ["a", "b", "c"] })).toMatchObject(no("VALIDATION_FAILED", "/entityIds"));
  expect(await b.say("subscribe", { kinds: ["discovery"] })).toMatchObject(no("VALIDATION_FAILED", "/kinds"));
  b.on["unsubscribe"]?.({ type: "unsubscribe", sub: "1" });
  expect(b.watched()).toEqual([]);
});

test("переход: свой объект — с ответом, другой — без ответа, нет объекта — отказ", async () => {
  const b = bridge();
  expect(await b.say("navigate", { uid: "own" })).toMatchObject({ ok: true });
  expect(await b.say("navigate", { uid: "none" })).toMatchObject(no("NOT_FOUND"));
  expect(await b.say("navigate", { uid: ".." })).toMatchObject(no("VALIDATION_FAILED", "/uid"));
  const count = b.results.length;
  b.on["navigate"]?.({ type: "navigate", id: "x", uid: "other" });
  await vi.waitFor(() => {
    expect(b.went).toEqual(["own", "other"]);
  });
  expect(b.results).toHaveLength(count);
});

test("подтверждение: ответ человека; поля не по схеме — отказ", async () => {
  expect(await bridge({}, false).say("confirm", { title: "Точно?", text: "", count: 2 })).toMatchObject({
    ok: true,
    body: { confirmed: false },
  });
  const b = bridge();
  expect(await b.say("confirm", { title: "", text: "" })).toMatchObject(no("VALIDATION_FAILED", "/title"));
  expect(await b.say("confirm", { title: "a", text: "", lose: [1] })).toMatchObject(no("VALIDATION_FAILED", "/lose"));
  expect(await b.say("confirm", { title: "a", text: "", count: 0 })).toMatchObject(no("VALIDATION_FAILED", "/count"));
});
