import { beforeEach, expect, test, vi } from "vitest";
import type { Unit } from "../core/api/gen/contract.schemas";
import type { Outcome } from "../core/draft/apply";
import { ApiError } from "../core/api/problem";
import { addSteps, drafts, dropDraft, dropEdits, dropSteps, editUnit } from "../core/draft/drafts";
import { createDraftSync } from "./draftSync";
import { createHost } from "./host";
import type { Json } from "./messages";

const ORIGIN = "https://door.test";
const schema = { properties: { port: {}, beep: {}, ro: { readOnly: true } } };

function open({ readOnly = false } = {}) {
  let unit: Unit = { uid: "u", kind: "k", name: "Имя", parentId: null, version: "1", properties: { port: 80 } };
  const sent: Json[] = [];
  const invalid: boolean[] = [];
  const win = {
    postMessage: (m: Json, to: string) => {
      expect(to).toBe(ORIGIN);
      sent.push(m);
    },
  } as unknown as Window;
  const host = createHost({
    win,
    from: ORIGIN,
    to: ORIGIN,
    owner: { uid: "u", section: null, label: "" },
    readOnly,
    lang: "ru",
    theme: () => ({}),
    bridge: () => ({ on: {}, event: () => undefined, drop: () => undefined, info: () => ({}) }),
    draft: (post) =>
      createDraftSync({
        uid: "u",
        readOnly,
        post,
        schema: () => schema,
        cached: () => unit,
        read: () => Promise.resolve(unit),
        onInvalid: (x) => invalid.push(x),
      }),
    onReady: () => undefined,
    onHeight: () => undefined,
  });
  const sync = host.draft;
  if (!sync) throw new Error("нет черновика");
  const say = (type: string, data: Json = {}, origin = ORIGIN) => {
    host.receive({ source: win, origin, data: { proto: "setup/1", type, ...data } });
  };
  const server = (version: string, properties: Json) => {
    unit = { ...unit, version, properties };
  };
  const types = () => sent.splice(0).map((m) => m["type"]);
  return { host, sync, say, sent, types, invalid, server, unit: () => unit };
}
const draft = () => drafts.getState().drafts["u"]?.edits;
const done = (p: ReturnType<typeof open>, more: Partial<Outcome> = {}): Outcome => ({
  ok: [{ unit: p.unit(), rows: [] }],
  failed: [],
  steps: [],
  shown: true,
  ...more,
});

beforeEach(() => {
  vi.useRealTimers();
  drafts.setState({ drafts: {}, errors: {}, steps: {} });
});

test("до ready страница ничего не может; init — объект и черновик", () => {
  const p = open();
  editUnit(p.unit(), ["properties", "port"], 81);
  p.say("change", { patch: { port: 90 } });
  p.say("ready", {}, "https://evil.test");
  expect(p.sent).toEqual([]);
  p.say("ready");
  expect(p.sent[0]).toMatchObject({ proto: "setup/1", type: "init", uid: "u", draft: { port: 81 }, readOnly: false });
  expect(draft()).toEqual([{ path: ["properties", "port"], value: 81 }]);
});

test("правка страницы — черновик консоли целиком, обратно не приходит", () => {
  const p = open();
  p.say("ready");
  p.types();
  p.say("change", { patch: { port: 81, beep: true, ro: 1, none: 1 } });
  p.say("change", { patch: { beep: true } });
  p.sync.reconcile();
  expect(draft()).toEqual([{ path: ["properties", "beep"], value: true }]);
  expect(p.types()).toEqual([]);
});

test("только просмотр: правку консоль не берёт", () => {
  const p = open({ readOnly: true });
  p.say("ready");
  p.say("change", { patch: { port: 81 } });
  expect(draft()).toBeUndefined();
});

test("черновик изменили вне страницы — draft, сбросили — revert, чужая правка — revert только без черновика", () => {
  const p = open();
  p.say("ready");
  p.types();
  editUnit(p.unit(), ["properties", "port"], 81);
  p.sync.reconcile();
  expect(p.sent).toMatchObject([{ type: "draft", patch: { port: 81 } }]);
  p.types();
  p.server("2", { port: 85 });
  p.sync.reconcile();
  expect(p.types()).toEqual([]);
  dropDraft("u");
  p.sync.reconcile();
  expect(p.sent).toMatchObject([{ type: "revert", unit: { version: "2" }, steps: [] }]);
  p.types();
  p.server("3", { port: 86 });
  p.sync.reconcile();
  p.sync.reconcile();
  expect(p.types()).toEqual(["revert"]);
  expect(p.invalid.at(-1)).toBe(false);
});

test("страница сняла поле, правку убрали вне её — revert: снятое поле и «правок нет» — разное", () => {
  const p = open();
  p.say("ready");
  p.say("change", { patch: { port: null } });
  p.types();
  dropDraft("u");
  p.sync.reconcile();
  expect(p.types()).toEqual(["revert"]);
  editUnit(p.unit(), ["properties", "port"], undefined);
  p.sync.reconcile();
  expect(p.sent).toMatchObject([{ type: "draft", patch: { port: null } }]);
});

test("flush: страница отдаёт ввод и отвечает; молчит — через 2 секунды идём дальше", async () => {
  vi.useFakeTimers();
  const p = open();
  expect(await p.sync.flush()).toBe(true);
  p.say("ready");
  const answered = p.sync.flush();
  p.say("flushed", { seq: 99 });
  p.say("flushed", { seq: 1 });
  expect(await answered).toBe(true);
  const silent = p.sync.flush();
  await vi.advanceTimersByTimeAsync(2000);
  expect(await silent).toBe(false);
});

test("«Применить» прошло — applied; отказ — revert и прежний черновик", async () => {
  const p = open();
  p.say("ready");
  p.say("change", { patch: { port: 81 } });
  p.types();
  await expect(p.sync.apply(() => Promise.reject(new ApiError(412, null)))).rejects.toThrow();
  expect(p.sent).toMatchObject([{ type: "revert" }, { type: "draft", patch: { port: 81 } }]);
  p.types();
  await p.sync.apply(() => {
    dropEdits("u");
    p.server("2", { port: 81 });
    return Promise.resolve(done(p));
  });
  p.sync.reconcile();
  expect(p.sent).toMatchObject([{ type: "applied", unit: { version: "2", properties: { port: 81 } } }]);
});

test("шаги моста: итог каждого; отказ всей операции — fail, шаги остаются", async () => {
  const p = open();
  p.say("ready");
  const step = { owner: "u", step: 1, op: "deleteUnit", item: { uid: "x" }, label: "Удалить", result: "" };
  addSteps("u", [step]);
  p.sync.reconcile();
  expect(p.sent.at(-1)).toMatchObject({ type: "draft", steps: [{ step: 1, op: "deleteUnit", label: "Удалить" }] });
  p.types();
  const refusal = new ApiError(412, { code: "VERSION_MISMATCH", message: "" } as never);
  await expect(p.sync.apply(() => Promise.reject(refusal))).rejects.toThrow();
  expect(p.sent).toMatchObject([
    { type: "applied", steps: [{ step: 1, state: "fail", code: "VERSION_MISMATCH" }] },
    { type: "draft" },
  ]);
  p.types();
  await p.sync.apply(() => {
    dropSteps([step]);
    return Promise.resolve(done(p, { ok: [], steps: [{ owner: "u", step: 1, state: "ok", createdId: "n" }] }));
  });
  expect(p.sent).toMatchObject([{ type: "applied", steps: [{ step: 1, state: "ok", createdId: "n" }] }]);
});

test("рамка закрылась — странице больше ничего не уходит и от неё не приходит", () => {
  const p = open();
  p.say("ready");
  p.types();
  p.host.close();
  p.say("change", { patch: { port: 81 } });
  p.host.retheme();
  expect(p.sent).toEqual([]);
  expect(draft()).toBeUndefined();
});
