import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { holdIn, keyOf, renewSince, undoBlock, undoneNow, windowFrom } from "./blocks";
import { clearPlan } from "./clear";
import { draftRows, plan, type BlockRef } from "./draft";
import {
  acceptLater,
  addSteps,
  drafts,
  dropApplied,
  editUnit,
  setErrors,
  startSending,
  type DraftStep,
  dropPaths,
  forgetGone,
  openDrafts,
  settleAccepted,
} from "./drafts";
import { workedIn, workIn, working } from "./working";

const unit = (uid: string, parentId: string | null = null): Unit => ({
  uid,
  kind: "k",
  name: uid,
  parentId,
  version: "1",
  properties: { port: 80, ip: "a" },
});
const step = (owner: string, label: string, page?: string): DraftStep => ({
  owner,
  step: 0,
  op: "x",
  item: { uid: owner },
  label,
  result: "",
  ...(page && { page }),
});
const conn: BlockRef = { owner: "cam", tab: "gen", id: "conn" };
const ident: BlockRef = { owner: "cam", tab: "gen", id: "ident" };
const port = ["properties", "port"];
const ip = ["properties", "ip"];
const edits = (uid: string) => drafts.getState().drafts[uid]?.edits.map((e) => [e.path.at(-1), e.value]);
const labels = (owner: string) => drafts.getState().steps[owner]?.map((s) => s.label);

beforeEach(() => {
  drafts.setState({ drafts: {}, steps: {}, errors: {}, sending: [], accepted: {} });
  workIn(null);
});

test("«Отменить» блока убирает его правки и шаги у всех объектов, чужие остаются", () => {
  workIn(conn);
  editUnit(unit("cam"), port, 81);
  editUnit(unit("stream", "cam"), port, 82);
  addSteps("cam", [step("cam", "блока")]);
  workIn(ident);
  editUnit(unit("cam"), ["name"], "Имя");
  workIn(null);
  addSteps("cam", [step("cam", "не блока")]);
  undoBlock(conn);
  expect(edits("cam")).toEqual([["name", "Имя"]]);
  expect(edits("stream")).toBeUndefined();
  expect(labels("cam")).toEqual(["не блока"]);
});

describe("из блока открыто окно", () => {
  const key = keyOf(conn);
  const draw = (again: () => void) => again();
  /** Окно закрыли, и всё, что ждало этого, прошло */
  const closed = (...windows: (() => void)[]) => {
    for (const close of windows) close();
    vi.runAllTimers();
  };
  const apply = (at: BlockRef) => {
    workIn(at);
    editUnit(unit("cam"), port, 81);
    const was = drafts.getState();
    dropApplied("cam", [{ path: port, from: 80, to: 81 }]);
    renewSince(was);
  };
  let [first, other] = [0, 0];
  beforeEach(() => {
    vi.useFakeTimers();
    [first, other] = [undoneNow(conn), undoneNow(ident)];
  });
  afterEach(() => vi.useRealTimers());

  test("правки применили: блок рисуется заново один раз, когда закроют последнее окно; другой блок — сразу", () => {
    const closeWindow = windowFrom(key, draw);
    const closeQuestion = windowFrom(key, draw);
    apply(conn);
    apply(conn);
    apply(ident);
    expect([undoneNow(conn), undoneNow(ident)]).toEqual([first, other + 1]);
    closed(closeQuestion);
    expect(undoneNow(conn)).toBe(first);
    closed(closeWindow);
    expect(undoneNow(conn)).toBe(first + 1);
  });

  test("ничего не применяли: окно закрыли, и блок тот же", () => {
    closed(windowFrom(key, draw));
    expect(undoneNow(conn)).toBe(first);
  });

  test("вместо закрытого окна в тот же миг открыли следующее: блок ждёт и его", () => {
    const closeLoading = windowFrom(key, draw);
    apply(conn);
    closeLoading();
    const closeForm = windowFrom(key, draw);
    vi.runAllTimers();
    expect(undoneNow(conn)).toBe(first);
    closed(closeForm);
    expect(undoneNow(conn)).toBe(first + 1);
  });

  test("выбранное в окне в план ещё не пошло: блок не рисуется, выбранное остаётся", () => {
    const close = windowFrom(key, draw);
    apply(conn);
    const free = holdIn("file", conn);
    closed(close);
    free();
    expect(undoneNow(conn)).toBe(first);
  });

  test("план очистили, пока окно открыто: блок уже нарисован заново, второй раз не нужно", () => {
    const close = windowFrom(key, draw);
    apply(conn);
    clearPlan();
    expect(undoneNow(conn)).toBe(first + 1);
    closed(close);
    expect(undoneNow(conn)).toBe(first + 1);
  });
});

test("принятую сервером правку «Отменить» блока и «Сбросить» не трогают, «Вернуть» возвращает остальное", () => {
  workIn(conn);
  editUnit(unit("cam"), port, 81);
  acceptLater(unit("cam"), [{ path: port, from: 80, to: 81 }]);
  editUnit(unit("cam"), ip, "b");
  undoBlock(conn);
  expect(edits("cam")).toEqual([["port", 81]]);
  editUnit(unit("cam"), ip, "b");
  const restore = clearPlan("cam");
  expect(edits("cam")).toEqual([["port", 81]]);
  restore();
  expect(edits("cam")).toHaveLength(2);
  expect(edits("cam")).toContainEqual(["ip", "b"]);
  clearPlan();
  expect(edits("cam")).toEqual([["port", 81]]);
});

test("новую правку поверх принятой убрали: поле снова показывает принятое, «Вернуть» возвращает новую", () => {
  const start = () => {
    drafts.setState({ drafts: {}, accepted: {} });
    workIn(conn);
    editUnit(unit("cam"), port, 81);
    acceptLater(unit("cam"), [{ path: port, from: 80, to: 81 }]);
    editUnit(unit("cam"), port, 82);
  };
  start();
  undoBlock(conn);
  expect(edits("cam")).toEqual([["port", 81]]);
  start();
  dropPaths("cam", [port]);
  expect(edits("cam")).toEqual([["port", 81]]);
  start();
  const restore = clearPlan("cam");
  expect(edits("cam")).toEqual([["port", 81]]);
  expect(openDrafts(drafts.getState())).toEqual({});
  restore();
  expect(edits("cam")).toEqual([["port", 82]]);
});

test("«Вернуть» не возвращает принятое, которое сервер за это время применил; новая правка — против него", () => {
  const now = { ...unit("cam"), version: "2", properties: { port: 81, ip: "a" } };
  const accept = () => {
    editUnit(unit("cam"), port, 81);
    acceptLater(unit("cam"), [{ path: port, from: 80, to: 81 }]);
  };
  accept();
  editUnit(unit("cam"), ip, "b");
  let restore = clearPlan("cam");
  settleAccepted(now);
  expect(edits("cam")).toBeUndefined();
  restore();
  expect(edits("cam")).toEqual([["ip", "b"]]);

  drafts.setState({ drafts: {}, accepted: {} });
  accept();
  editUnit(unit("cam"), port, 82);
  restore = clearPlan("cam");
  settleAccepted(now);
  restore();
  const draft = drafts.getState().drafts["cam"];
  expect(draft && plan(draft, now)).toEqual([{ path: port, from: 81, to: 82 }]);
});

test("объекта с принятой правкой больше нет: сама она новой правкой не становится", () => {
  editUnit(unit("cam"), port, 81);
  acceptLater(unit("cam"), [{ path: port, from: 80, to: 81 }]);
  forgetGone("cam");
  expect(drafts.getState()).toMatchObject({ drafts: {}, accepted: {} });
});

test("поле правили в двух блоках — правка принадлежит последнему", () => {
  workIn(conn);
  editUnit(unit("cam"), port, 81);
  workIn(ident);
  editUnit(unit("cam"), port, 82);
  undoBlock(conn);
  expect(edits("cam")).toEqual([["port", 82]]);
  undoBlock(ident);
  expect(drafts.getState().drafts).toEqual({});
});

test("очистить план карточки: её объект, дети и шаги её страницы; чужое остаётся, «Вернуть» возвращает", () => {
  editUnit(unit("cam"), port, 81);
  editUnit(unit("stream", "cam"), port, 82);
  editUnit(unit("other"), port, 83);
  addSteps("cam", [step("cam", "свой")]);
  addSteps("other", [step("other", "чужой"), step("other", "с карточки", "cam")]);
  const before = drafts.getState();
  const restore = clearPlan("cam");
  expect(Object.keys(drafts.getState().drafts)).toEqual(["other"]);
  expect(labels("cam")).toBeUndefined();
  expect(labels("other")).toEqual(["чужой"]);
  restore();
  expect(drafts.getState().drafts).toEqual(before.drafts);
  expect(labels("cam")).toEqual(["свой"]);
  expect(labels("other")?.toSorted()).toEqual(["с карточки", "чужой"]);
});

test("очистить план всех объектов", () => {
  editUnit(unit("cam"), port, 81);
  editUnit(unit("other"), port, 83);
  addSteps("other", [step("other", "шаг")]);
  clearPlan();
  expect(drafts.getState()).toMatchObject({ drafts: {}, steps: {} });
});

test("«Вернуть» после новой правки: новая важнее, остальные прежние вернулись", () => {
  editUnit(unit("cam"), port, 81);
  editUnit(unit("cam"), ip, "b");
  const restore = clearPlan("cam");
  editUnit(unit("cam"), port, 90);
  restore();
  expect(edits("cam")).toEqual([
    ["ip", "b"],
    ["port", 90],
  ]);
});

test("«Отменить» блока снимает отказ сервера у его поля, чужой отказ остаётся", () => {
  workIn(conn);
  editUnit(unit("cam"), port, 81);
  workIn(ident);
  editUnit(unit("cam"), ["name"], "");
  const refusal = (field: string) => ({ field, code: "VALIDATION_FAILED" as const, message: "x" });
  setErrors("cam", [refusal("/properties/port"), refusal("/name")]);
  undoBlock(conn);
  expect(drafts.getState().errors["cam"]?.map((e) => e.field)).toEqual(["/name"]);
});

test("«Вернуть» не заводит второй раз шаг, который завели заново", () => {
  addSteps("cam", [step("cam", "Заменить"), step("cam", "Другой")]);
  const restore = clearPlan("cam");
  addSteps("cam", [{ ...step("cam", "Заменить"), result: "новый" }]);
  restore();
  expect(drafts.getState().steps["cam"]?.map((s) => [s.label, s.result])).toEqual([
    ["Другой", ""],
    ["Заменить", "новый"],
  ]);
});

test("ответ пришёл позже — правка принадлежит блоку, который спрашивал", () => {
  workIn(ident);
  workedIn(conn, () => editUnit(unit("cam"), port, 81));
  expect(working.getState().at).toBe(ident);
  undoBlock(ident);
  expect(edits("cam")).toEqual([["port", 81]]);
  undoBlock(conn);
  expect(edits("cam")).toBeUndefined();
});

test("поле изменили ещё раз, пока план применяли: новая правка ждёт, уже против применённого", () => {
  editUnit(unit("cam"), port, 81);
  editUnit(unit("cam"), ip, "b");
  editUnit(unit("cam"), port, 82);
  dropApplied("cam", [
    { path: port, from: 80, to: 81 },
    { path: ip, from: "a", to: "b" },
  ]);
  expect(edits("cam")).toEqual([["port", 82]]);
  const draft = drafts.getState().drafts["cam"];
  expect(draft && draftRows(draft)).toEqual([{ path: port, from: 81, to: 82 }]);
});

test("вернули прежнее значение, пока план применяли: возврат ждёт, уже против применённого", () => {
  editUnit(unit("cam"), port, 81);
  const rows = [{ path: port, from: 80, to: 81 }];
  const end = startSending("cam", rows);
  editUnit(unit("cam"), port, 80);
  dropApplied("cam", rows);
  end();
  const draft = drafts.getState().drafts["cam"];
  expect(draft && draftRows(draft)).toEqual([{ path: port, from: 81, to: 80 }]);
  // Дальше — как обычно: вернули применённое — правки нет
  editUnit(unit("cam"), port, 81);
  expect(edits("cam")).toBeUndefined();
});

test("вернули прежнее значение, а план не применился: правки нет, остальные ждут", () => {
  editUnit(unit("cam"), port, 81);
  editUnit(unit("cam"), ip, "b");
  const rows = [
    { path: port, from: 80, to: 81 },
    { path: ip, from: "a", to: "b" },
  ];
  const end = startSending("cam", rows);
  editUnit(unit("cam"), port, 80);
  end();
  expect(edits("cam")).toEqual([["ip", "b"]]);
});

test("две отправки одного объекта: первая кончилась — возврат ждёт вторую", () => {
  editUnit(unit("cam"), port, 81);
  const rows = [{ path: port, from: 80, to: 81 }];
  const first = startSending("cam", rows);
  const second = startSending("cam", rows);
  editUnit(unit("cam"), port, 80);
  first();
  expect(edits("cam")).toEqual([["port", 80]]);
  dropApplied("cam", rows);
  second();
  const draft = drafts.getState().drafts["cam"];
  expect(draft && draftRows(draft)).toEqual([{ path: port, from: 81, to: 80 }]);
});
