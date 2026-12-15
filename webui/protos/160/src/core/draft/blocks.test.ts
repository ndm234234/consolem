import { beforeEach, expect, test } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { undoBlock } from "./blocks";
import { clearPlan } from "./clear";
import type { BlockRef } from "./draft";
import { addSteps, drafts, editUnit, type DraftStep } from "./drafts";
import { workIn } from "./working";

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
  drafts.setState({ drafts: {}, steps: {}, errors: {} });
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
