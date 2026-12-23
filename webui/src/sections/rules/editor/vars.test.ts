import { expect, test } from "vitest";
import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { fillLabels, fillTimes, misfits, plainTime, varFits, varGroup, type Var, type VarPlace } from "./vars";

const make = (name: string, more: Partial<Var> = {}): Var => ({ name, label: { text: `подпись ${name}` }, ...more });
const camera = make("камера");
const node = make("cameraNode", { kinds: ["camera"] });
const time = make("dateTime", { format: true });
const plate = make("plate", { events: ["plate.list", "lpr"] });
const load = make("cpuUsage", { events: ["load.high"], kinds: ["server"] });
const begin = make("startTime", { kinds: ["camera"], actions: ["export"], format: true });
const record = make("successRecordCheck", { checks: ["record"] });
const all = [camera, node, time, plate, load, begin, record];

const kindOf: Record<string, string> = { "load.high": "server", "io.input": "sensor" };
const place = (events: string[], more: Partial<VarPlace> = {}): VarPlace => ({
  content: {
    start: events.length ? "event" : "schedule",
    triggers: events.map((event): RuleTrigger => ({ source: "unit", event, target: null, match: {} })),
  },
  words: { eventKinds: (x) => [kindOf[x.event] ?? "camera"] },
  checks: [],
  ...more,
});
const names = (at: VarPlace) => all.filter((v) => varFits(v, at)).map((v) => v.name);

test("переменные — только те, у которых в этом правиле есть значение", () => {
  expect(names(place(["lpr"]))).toEqual(["камера", "cameraNode", "dateTime", "plate"]);
  expect(names(place(["motion"]))).toEqual(["камера", "cameraNode", "dateTime"]);
  expect(names(place(["load.high"]))).toEqual(["камера", "dateTime", "cpuUsage"]);
  expect(names(place(["io.input"]))).toEqual(["камера", "dateTime"]);
  expect(names(place([]))).toEqual(["камера", "dateTime"]);
});
test("событий несколько — хватает одного подходящего", () => {
  expect(names(place(["io.input", "lpr"]))).toContain("plate");
});
test("переменные экспорта — только в экспорте, итог проверки — только в её ветках", () => {
  expect(names(place(["io.input"], { action: "export" }))).toContain("startTime");
  expect(names(place(["motion"], { action: "ntf.email" }))).not.toContain("startTime");
  expect(names(place(["motion"], { checks: ["record"] }))).toContain("successRecordCheck");
});
test("группа — из каталога системы", () => {
  expect(all.map(varGroup)).toEqual(["main", "source", "time", "event", "event", "export", "check"]);
  // Система не сказала о переменной ничего
  expect(varGroup(make("site"))).toBe("main");
});
test("переменная без значения в этом месте названа один раз, незнакомая — нет", () => {
  expect(misfits("{plate} {plate} {камера} {dateTime@%Y@} {нет}", all, place(["motion"]))).toEqual(["plate"]);
  expect(misfits("{startTime@%H@}", all, place(["motion"]))).toEqual(["startTime"]);
});
test("время без своего формата", () => {
  expect(plainTime("в {dateTime}", all)).toBe("dateTime");
  expect(plainTime("в {dateTime@%H:%M@}", all)).toBeUndefined();
});
test("время со своим форматом — как в готовом тексте; незнакомый код и другая переменная остаются", () => {
  const at = new Date(2026, 11, 3, 8, 5, 9);
  expect(fillTimes("{камера}_{startTime@%Y-%m-%d_%H-%M-%S@}", all, at)).toBe("{камера}_2026-12-03_08-05-09");
  expect(fillTimes("{dateTime@%d %q@} {dateTime} {plate@%Y@}", all, at)).toBe("03 %q {dateTime} {plate@%Y@}");
});
test("в примере вместо переменной без образца — её пояснение", () => {
  expect(fillLabels("Номер {plate}, {нет}", all, (v) => v.label.text)).toBe("Номер ‹подпись plate›, {нет}");
});
