import { notifyManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import type { Operation, OperationItem, Unit } from "../api/gen/contract.schemas";
import { ApiError } from "../api/problem";
import { unitsQuery } from "../units/lists";
import { unitQuery } from "../units/queries";
import { createApply, editFailed, parentsFirst } from "./apply";
import { draftRows, plan } from "./draft";
import {
  acceptLater,
  drafts,
  dropEdits,
  editUnit,
  markOf,
  openDrafts,
  replaceProperties,
  settleAccepted,
  type DraftStep,
} from "./drafts";

const server = vi.hoisted(() => ({ createOperation: vi.fn(), patchUnit: vi.fn(), getUnit: vi.fn() }));
vi.mock("../api/gen/contract", async (load) => ({ ...(await load<object>()), ...server }));

const at = (uid: string, name: string, parentId: string | null = null) => ({
  unit: { uid, name, parentId } as Unit,
  rows: [],
});

test("порядок плана: по имени, дети — после родителя", () => {
  const list = [at("s", "А поток", "c"), at("x", "Б"), at("c", "Камера")];
  expect(parentsFirst(list).map((p) => p.unit.uid)).toEqual(["x", "c", "s"]);
});

test("ifEditFails: шаг прошёл, правка его объекта — нет; «принято, применится» — не отказ", async () => {
  const seen: string[][] = [];
  const step = (uid: string): DraftStep => ({
    owner: uid,
    step: 0,
    op: "rule",
    item: { uid },
    label: "",
    result: "",
    ifEditFails: (ids) => {
      seen.push([...ids]);
      return Promise.resolve();
    },
  });
  const item = (
    index: number,
    targetId: string,
    state: "ok" | "fail",
    more: Partial<OperationItem> = {},
  ): OperationItem => ({
    index,
    targetId,
    state,
    code: state === "ok" ? null : "SERVER_OFFLINE",
    ...more,
  });
  const made = { rules: [{ id: "r1", name: "", change: "created" as const }] };
  const units = [at("a", "А"), at("b", "Б"), at("c", "В")];
  await editFailed(
    units,
    [step("a"), step("b"), step("c")],
    [
      item(0, "a", "fail"),
      item(1, "b", "fail", { params: { kept: "op1" } }),
      item(2, "c", "ok"),
      item(3, "a", "ok", made),
      item(4, "b", "ok", made),
      item(5, "c", "ok", made),
    ],
  );
  expect(seen).toEqual([["r1"]]);
});

const PORT = ["properties", "port"];
const cam = (port = 80): Unit => ({
  uid: "cam",
  kind: "camera",
  name: "Камера",
  parentId: null,
  version: "1",
  properties: { port },
});
const done = (item: Partial<OperationItem>) =>
  ({ id: "op", state: "done", items: [{ index: 0, targetId: "cam", state: "fail", ...item }] }) as Operation;
/** Применить 81 вместо 80; пока план отправляют, человек набрал typed. show — чем кончилась операция. */
async function applyWhile(typed: number, show: (o: Operation) => Promise<Operation>) {
  editUnit(cam(), PORT, 81);
  server.createOperation.mockResolvedValue({ id: "op", state: "running", items: [] });
  const apply = createApply(new QueryClient(), { can: () => true, feature: () => false }, (operation) => {
    editUnit(cam(), PORT, typed);
    return show(operation);
  });
  await apply({ units: [{ unit: cam(), rows: [{ path: PORT, from: 80, to: 81 }] }], steps: [] }).catch(() => undefined);
  return drafts.getState().drafts["cam"];
}
beforeEach(() => {
  drafts.setState({ drafts: {}, steps: {}, errors: {}, sending: [], accepted: {} });
});

test("применилось: правку снимают, когда экран уже получил новое значение", async () => {
  const client = new QueryClient();
  const port = (u?: Unit) => u?.properties["port"];
  server.getUnit.mockResolvedValue(cam(80));
  server.createOperation.mockResolvedValue({ id: "op", state: "running", items: [] });
  let screen: unknown;
  // Так слушает useQuery: об ответе экран узнаёт отдельной задачей
  const leave = new QueryObserver(client, unitQuery("cam")).subscribe(
    notifyManager.batchCalls(({ data }) => {
      screen = port(data);
    }),
  );
  await vi.waitFor(() => expect(screen).toBe(80));
  editUnit(cam(), PORT, 81);
  const seen: unknown[] = [];
  const stop = drafts.subscribe((s) => {
    if (!s.drafts["cam"]) seen.push(screen);
  });
  const apply = createApply(client, { can: () => true, feature: () => false }, () => {
    server.getUnit.mockResolvedValue(cam(81));
    return Promise.resolve(done({ state: "ok", code: null }));
  });
  await apply({ units: [{ unit: cam(), rows: [{ path: PORT, from: 80, to: 81 }] }], steps: [] });
  stop();
  leave();
  expect(new Set(seen)).toEqual(new Set([81]));
});

const waits = () => drafts.getState().accepted["cam"];
const KEPT = { code: "SERVER_OFFLINE", params: { targetId: "cam", kept: "k1" } } as const;

test("«принято, применится», а поле вернули: возврат ждёт против значения, которое применится", async () => {
  const draft = await applyWhile(80, () => Promise.resolve(done(KEPT)));
  expect(draft && draftRows(draft, waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
  // Сервер ещё не применил: строка плана не пропала, и своё же 80 не названо чужим
  expect(draft && plan(draft, cam(80), waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
  expect(draft && plan(draft, cam(81), waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
});

test("итог принятой операции не прочитался, а поле вернули: возврат ждёт", async () => {
  const draft = await applyWhile(80, () => Promise.reject(new Error("нет связи")));
  expect(draft && plan(draft, cam(80), waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
  expect(draft && plan(draft, cam(81), waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
});

test("обычный отказ, а поле вернули: пустой правки нет", async () => {
  expect(await applyWhile(80, () => Promise.resolve(done({ code: "SERVER_OFFLINE" })))).toBeUndefined();
});

test("принятую правку не трогали: ждёт в черновике и уходит сама, когда сервер её применил", async () => {
  const draft = await applyWhile(81, () => Promise.resolve(done(KEPT)));
  expect(draft && draftRows(draft, waits())).toEqual([{ path: PORT, from: 80, to: 81 }]);
  expect(settleAccepted(cam(80))).toBe(false);
  expect(drafts.getState().drafts["cam"]).toBeDefined();
  expect(settleAccepted(cam(81))).toBe(true);
  expect(drafts.getState()).toMatchObject({ drafts: {}, accepted: {} });
});

test("поле вернули уже после «принято, применится»: возврат — правка и после применения", async () => {
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  editUnit(cam(), PORT, 80);
  settleAccepted(cam(81));
  const draft = drafts.getState().drafts["cam"];
  expect(draft && draftRows(draft, waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
  // Дальше — как обычно: вернули применённое — правки нет
  editUnit(cam(81), PORT, 81);
  expect(drafts.getState().drafts["cam"]).toBeUndefined();
});

test("пометка объекта: «принято», пока ждать — всё, что осталось; новая правка и непрочитанный итог — «не применено»", async () => {
  const mark = () => markOf(drafts.getState(), "cam");
  expect(mark()).toBeNull();
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  expect(mark()).toBe("accepted");
  editUnit(cam(), ["name"], "Другая");
  expect(mark()).toBe("draft");
  // Сбросили черновик: принятое сервер всё равно применит
  dropEdits("cam");
  expect(mark()).toBe("accepted");
  editUnit(cam(), PORT, 80);
  expect(mark()).toBe("draft");
  drafts.setState({ drafts: {}, accepted: {} });
  await applyWhile(81, () => Promise.reject(new Error("нет связи")));
  expect(mark()).toBe("draft");
  drafts.setState({ drafts: {}, accepted: {} });
  await applyWhile(81, () => Promise.resolve(done({ code: "LICENSE_EXCEEDED" })));
  expect(mark()).toBe("draft");
});

test("что ещё применять: принятой правки там нет, значение на экране остаётся", async () => {
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  expect(openDrafts(drafts.getState())).toEqual({});
  editUnit(cam(), ["name"], "Другая");
  expect(openDrafts(drafts.getState())["cam"]?.edits.map((e) => e.path)).toEqual([["name"]]);
  // Принятое — в base: шаги плана и проверки видят его
  expect(openDrafts(drafts.getState())["cam"]?.base.properties["port"]).toBe(81);
  expect(drafts.getState().drafts["cam"]?.edits).toHaveLength(2);
  editUnit(cam(), PORT, 80);
  expect(openDrafts(drafts.getState())["cam"]?.edits).toHaveLength(2);
});

test("после принятой правки ушла вторая, итог не прочитался: первая больше не считается последней", () => {
  acceptLater(cam(), [{ path: PORT, from: 80, to: 81 }]);
  acceptLater(cam(), [{ path: PORT, from: 81, to: 82 }], true);
  editUnit(cam(), PORT, 81);
  expect(openDrafts(drafts.getState())["cam"]?.edits).toHaveLength(1);
});

test("вместо принятого на сервере третье значение: спор виден", async () => {
  const draft = await applyWhile(80, () => Promise.resolve(done(KEPT)));
  expect(draft && plan(draft, cam(90), waits())).toEqual([{ path: PORT, from: 81, to: 80, theirs: { value: 90 } }]);
});

test("сброс правок принятую не отменяет: новая правка — против неё", async () => {
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  dropEdits("cam");
  editUnit(cam(), PORT, 82);
  const draft = drafts.getState().drafts["cam"];
  expect(draft && draftRows(draft, waits())).toEqual([{ path: PORT, from: 81, to: 82 }]);
});

test("принятый секрет сервер не отдаёт: правка уходит по новой версии", () => {
  const pass = ["properties", "pass"];
  editUnit(cam(), pass, "x");
  drafts.setState({ accepted: { cam: [{ path: pass, from: undefined, to: "x", version: "1", kind: "camera" }] } });
  const of = (version: string): Unit => ({ ...cam(), version, secrets: { pass: { set: true } } as never });
  expect(settleAccepted(of("1"))).toBe(false);
  expect(settleAccepted(of("2"))).toBe(true);
  expect(drafts.getState().drafts["cam"]).toBeUndefined();
});

test("поле было пустым, а версия сменилась из-за другой правки: принятая правка ждёт дальше", () => {
  const note = ["properties", "note"];
  drafts.setState({ accepted: { cam: [{ path: note, from: undefined, to: "x", version: "1", kind: "camera" }] } });
  editUnit(cam(), note, undefined);
  expect(settleAccepted({ ...cam(), version: "2" })).toBe(false);
  const draft = drafts.getState().drafts["cam"];
  expect(draft && plan(draft, cam(), waits())).toEqual([{ path: note, from: "x", to: undefined }]);
});

test("итог возврата тоже не прочитался: своё значение не названо чужим", async () => {
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  editUnit(cam(), PORT, 80);
  acceptLater(cam(), [{ path: PORT, from: 81, to: 80 }]);
  const draft = drafts.getState().drafts["cam"];
  expect(draft && plan(draft, cam(81), waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
});

test("правки своей страницы: возврат, пока сервер не применил принятое, — тоже правка", async () => {
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  replaceProperties(cam(), [{ path: PORT, value: 80 }]);
  const draft = drafts.getState().drafts["cam"];
  expect(draft && draftRows(draft, waits())).toEqual([{ path: PORT, from: 81, to: 80 }]);
});

test("второе изменение тоже ушло без итога: первое, применившись, не названо чужим", async () => {
  await applyWhile(81, () => Promise.resolve(done(KEPT)));
  editUnit(cam(), PORT, 82);
  acceptLater(cam(), [{ path: PORT, from: 81, to: 82 }], true);
  settleAccepted(cam(81));
  const draft = drafts.getState().drafts["cam"];
  expect(draft && plan(draft, cam(81), waits())).toEqual([{ path: PORT, from: 81, to: 82 }]);
});

test("операцию отклонили с несколькими полями: каждый объект получает все свои отказы", async () => {
  const of = (uid: string) => ({ unit: { ...cam(), uid }, rows: [{ path: PORT, from: 80, to: 81 }] });
  const errors = ["/items/0/patch/properties/port", "/items/0/patch/name", "/items/1/patch/name"].map((field) => ({
    code: "VALIDATION_FAILED" as const,
    message: "",
    field,
  }));
  server.createOperation.mockRejectedValue(new ApiError(422, { code: "VALIDATION_FAILED", message: "", errors }));
  const apply = createApply(new QueryClient(), { can: () => true, feature: () => false }, () =>
    Promise.reject(new Error()),
  );
  await expect(apply({ units: [of("a"), of("b")], steps: [] })).rejects.toThrow("422");
  const fields = (uid: string) => drafts.getState().errors[uid]?.map((e) => e.field);
  expect([fields("a"), fields("b")]).toEqual([["/properties/port", "/name"], ["/name"]]);
});

test("перенос папки — свой шаг после правок; несколько переносов — сверху вниз по итоговому дереву", async () => {
  const folder = (uid: string, parentId: string | null) => ({ ...cam(), uid, kind: "folder", name: uid, parentId });
  // На сервере a → b и c → d; по плану d в корне, a в d, c в b
  const all = [folder("a", null), folder("b", "a"), folder("c", null), folder("d", "c")];
  const client = new QueryClient();
  client.setQueryData(unitsQuery({ implements: "core.folder/1" }).queryKey, all);
  const move = (uid: string, to: string | null) => ({
    unit: all.find((f) => f.uid === uid) ?? cam(),
    rows: [{ path: ["parentId"], from: null, to }],
  });
  const a = move("a", "d");
  const named = { ...a, rows: [{ path: ["name"], from: "a", to: "А" }, ...a.rows] };
  server.createOperation.mockRejectedValue(new ApiError(409, { code: "BUSY", message: "" }));
  const apply = createApply(client, { can: () => true, feature: () => false }, () => Promise.reject(new Error()));
  await expect(apply({ units: [named, move("c", "b"), move("d", null)], steps: [] })).rejects.toThrow("409");
  expect(server.createOperation.mock.lastCall?.[0]).toMatchObject({
    items: [
      { uid: "a", patch: { name: "А" } },
      { uid: "d", move: null },
      { uid: "a", move: "d" },
      { uid: "c", move: "b" },
    ],
  });
});
