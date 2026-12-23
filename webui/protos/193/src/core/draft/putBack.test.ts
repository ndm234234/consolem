import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, test } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { plan } from "./draft";
import { addSteps, drafts, editUnit, type DraftStep } from "./drafts";
import { putBack } from "./putBack";

const unit = (version: string, properties: object, secrets?: object) =>
  ({ uid: "a", kind: "cam", version, name: "a", properties, ...(secrets && { secrets }) }) as unknown as Unit;
const PORT = ["properties", "port"];
const client = new QueryClient();
const reads = (now: Unit) => () => Promise.resolve({ units: [now], gone: new Set<string>() });
const NOTHING = { lost: [], gone: [] };
const editsOf = () => drafts.getState().drafts["a"]?.edits.map(({ path, value }) => [path.at(-1), value]);
const step = (more: Partial<DraftStep> = {}): DraftStep => ({
  owner: "p",
  step: 1,
  op: "patchUnit",
  item: { uid: "a", patch: { name: "b" } },
  version: "v1",
  label: "шаг",
  result: "",
  ...more,
});
beforeEach(() => {
  drafts.setState({ drafts: {}, steps: {}, errors: {}, sending: [], accepted: {} });
});

test("правка снова в плане, с блоком, и конфликта с тем, что на сервере, нет", async () => {
  const block = { owner: "a", tab: "gen", id: "net" };
  const now = unit("v3", { port: 80 });
  await putBack(client, [{ base: unit("v1", { port: 80 }), edits: [{ path: PORT, value: 81, block }] }], reads(now));
  const draft = drafts.getState().drafts["a"];
  expect(draft?.edits).toEqual([{ path: PORT, value: 81, block }]);
  expect(draft && plan(draft, now)).toEqual([{ path: PORT, from: 80, to: 81 }]);
});

test("что человек сделал заново, остаётся его — и тоже без ложного конфликта", async () => {
  // Применилось 81, человек набрал 82, затем сервер вернул 80
  editUnit(unit("v2", { port: 81 }), PORT, 82);
  const now = unit("v3", { port: 80 });
  const back = [{ base: unit("v1", { port: 80 }), edits: [{ path: PORT, value: 81 }] }];
  await putBack(client, back, reads(now));
  expect(editsOf()).toEqual([["port", 82]]);
  const draft = drafts.getState().drafts["a"];
  expect(draft && plan(draft, now)).toEqual([{ path: PORT, from: 80, to: 82 }]);
  await putBack(client, back, reads(now));
  expect(editsOf()).toEqual([["port", 82]]);
});

test("секрет без значения в план не возвращается", async () => {
  const now = unit("v3", {}, { pass: true });
  const edits = [
    { path: ["properties", "pass"], value: undefined },
    { path: ["name"], value: "b" },
  ];
  await putBack(client, [{ base: now, edits }], reads(now));
  expect(editsOf()).toEqual([["name", "b"]]);
});

test("объекты не прочитались: правка не теряется", async () => {
  const back = [{ base: unit("v1", { port: 80 }), edits: [{ path: PORT, value: 81 }] }];
  await putBack(client, back, () => Promise.reject(new Error("сеть")));
  expect(editsOf()).toEqual([["port", 81]]);
});

test("шаг страницы: свежая версия, свой номер и один раз", async () => {
  addSteps("p", [step({ item: { uid: "a", patch: { name: "c" } } })]);
  const own = step();
  const back = [{ step: own }];
  expect(await putBack(client, back, reads(unit("v3", {})))).toEqual(NOTHING);
  await putBack(client, back, reads(unit("v4", {})));
  const steps = drafts.getState().steps["p"] ?? [];
  expect(steps.map((s) => [s.step, s.version, s.item.patch?.name])).toEqual([
    [1, "v1", "c"],
    [2, "v4", "b"],
  ]);
});

test("шаг, который повторить нельзя, назван, а не потерян молча", async () => {
  const send = () => Promise.resolve(undefined);
  const rule = step({ label: "Правило", op: "rule", item: { uid: "a", params: {} }, alone: true, send, noUndo: true });
  expect(await putBack(client, [{ step: rule }], reads(unit("v3", {})))).toEqual({ lost: ["Правило"], gone: [] });
  // Человек уже задал его заново — говорить не о чем
  addSteps("p", [{ ...rule, item: { uid: "a", params: { on: true } } }]);
  expect(await putBack(client, [{ step: rule }], reads(unit("v3", {})))).toEqual(NOTHING);
});

test("сервер не отвечает за этот объект: правка в плане; объекта больше нет — он назван", async () => {
  const back = [{ base: unit("v1", { port: 80 }), edits: [{ path: PORT, value: 81 }] }];
  const silent = () => Promise.resolve({ units: [], gone: new Set<string>() });
  expect(await putBack(client, back, silent)).toEqual(NOTHING);
  expect(editsOf()).toEqual([["port", 81]]);
  drafts.setState({ drafts: {} });
  const deleted = () => Promise.resolve({ units: [], gone: new Set(["a"]) });
  expect(await putBack(client, back, deleted)).toEqual({ lost: [], gone: ["a"] });
  expect(editsOf()).toBeUndefined();
});

test("человек уже правит поле внутри возвращаемого: его правка остаётся, а возвращаемая названа", async () => {
  const now = unit("v3", { net: { port: 80 } });
  editUnit(now, ["properties", "net", "port"], 82);
  const back = [{ base: unit("v1", {}), edits: [{ path: ["properties", "net"], value: { port: 81 } }] }];
  expect(await putBack(client, back, reads(now))).toEqual({ lost: ["a"], gone: [] });
  expect(editsOf()).toEqual([["port", 82]]);
});

test("правка, которая на сервере осталась, в план не ложится", async () => {
  const back = [{ base: unit("v1", { port: 80 }), edits: [{ path: PORT, value: 81 }] }];
  expect(await putBack(client, back, reads(unit("v2", { port: 81 })))).toEqual(NOTHING);
  expect(editsOf()).toBeUndefined();
});
