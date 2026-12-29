import { describe, expect, test } from "vitest";
import type { Tools } from "./tools";
import { fieldsProblem } from "./actions";

const units = new Map([
  ["plan", { properties: { mapType: "plan" } }],
  ["geo", { properties: { mapType: "geo" } }],
]);
const tools = { t: (key: string) => key, words: { units } } as unknown as Pick<Tools, "t" | "words">;
/** `undeclared` — поля, о которых система не знает */
const said = (key: string, values: Record<string, unknown>, ...undeclared: string[]) =>
  fieldsProblem(key, values, "Действие", tools, (id) => !undeclared.includes(id));

describe("поля действия, которые заполняют вместе", () => {
  test("выключить: без поля — без срока, пустое поле — ошибка", () => {
    expect(said("disable", {})).toBe("");
    expect(said("disable", { minutes: 0 })).toBe("");
    expect(said("disable", { minutes: 5 })).toBe("");
    expect(said("disable", { minutes: "" })).toBe("rules.bad.disable");
    expect(said("disable", { minutes: -5 })).toBe("rules.bad.disable");
  });
  test("обход: начать — только названный, остановить — любой", () => {
    expect(said("ptz.tour", { command: "start" })).toBe("rules.bad.tour");
    expect(said("ptz.tour", { command: "start", tour: "t1" })).toBe("");
    expect(said("ptz.tour", { command: "stop" })).toBe("");
  });
  test("звук с микрофона: нужен конец", () => {
    expect(said("play", { source: "mic" })).toBe("rules.bad.micEnd");
    expect(said("play", { source: "mic", until: "file" })).toBe("rules.bad.micEnd");
    expect(said("play", { source: "mic", until: "stop" })).toBe("");
    expect(said("play", { file: "a.wav" })).toBe("");
  });
  test("положение: широта и долгота — вместе; у плана о лишнем говорит поле", () => {
    const map = { view: "map", mapId: "geo" };
    expect(said("client.view", map)).toBe("");
    expect(said("client.view", { ...map, zoom: 5 })).toBe("rules.bad.place");
    expect(said("client.view", { ...map, lat: 0 })).toBe("rules.bad.place");
    expect(said("client.view", { ...map, lat: 0, lon: 0 })).toBe("");
    expect(said("client.view", { ...map, mapId: "plan", lat: 1 })).toBe("");
    expect(said("client.view", { view: "select", lat: 1 })).toBe("");
    // Карты нет — полей положения в форме тоже нет
    expect(said("client.view", { view: "map", lat: 1 })).toBe("");
  });
  test("поля, которого система не объявила, не просят: в форме его нет", () => {
    expect(said("ptz.tour", { command: "start" }, "tour")).toBe("");
    expect(said("play", { source: "mic" }, "until")).toBe("");
    expect(said("client.view", { view: "map", mapId: "geo", lat: 1 }, "lon")).toBe("");
  });
});
