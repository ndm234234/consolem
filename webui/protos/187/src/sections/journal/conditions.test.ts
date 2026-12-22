import { expect, test } from "vitest";
import {
  conditionCount,
  isPending,
  joinTexts,
  params,
  parseInput,
  period,
  START,
  withLevel,
  withOnly,
  withoutLast,
  withValue,
} from "./conditions";

const NOW = Date.parse("2026-12-08T12:00:00Z");

test("без условий — сутки без служебных", () => {
  expect(params(START, "", NOW)).toEqual({ from: "2026-12-07T12:00:00.000Z", levelNot: "service" });
});

test("только и скрыть: значение в одном списке, объект — точно", () => {
  let c = withValue(START, "actor", "root", "only");
  c = withValue(c, "actor", "root", "not");
  c = withValue(c, "deviceId", "a", "only");
  expect(params(c, "", NOW)).toMatchObject({ actorNot: "root", deviceId: "a", deviceMatch: "exact" });
  expect(params(c, "", NOW)).not.toHaveProperty("actor");
  expect(withOnly(c, "actor", "root").not.actor).toEqual([]);
});

test("сервер или домен — свой параметр, вместе с объектом; Backspace его убирает", () => {
  const server = { ...START, place: { by: "serverId" as const, id: "s1" } };
  expect(params(withValue(server, "deviceId", "a", "only"), "", NOW)).toMatchObject({ serverId: "s1", deviceId: "a" });
  expect(params({ ...START, place: { by: "domainId", id: "d1" } }, "", NOW)).toMatchObject({ domainId: "d1" });
  expect(params(server, "", NOW)).not.toHaveProperty("deviceMatch");
  expect(conditionCount(server)).toBe(1);
  expect(params(withoutLast(server), "", NOW)).not.toHaveProperty("serverId");
});

test("период: готовый — от «сейчас», свой — с концом", () => {
  expect(period({ ...START, range: "1h" }, NOW)).toEqual({ from: "2026-12-08T11:00:00.000Z" });
  const span = { from: NOW - 1000, to: NOW };
  expect(period({ ...START, span }, NOW + 5000)).toEqual({
    from: "2026-12-08T11:59:59.000Z",
    to: "2026-12-08T12:00:00.000Z",
  });
});

test("группы: снять одну — условие, вернуть — условия нет", () => {
  const c = withLevel(START, "alarm");
  expect(c.levels).toEqual(["error", "audit", "info"]);
  expect(withLevel(c, "alarm").levels).toEqual([]);
});

test("тексты: «или» внутри условия, «и» между условиями", () => {
  expect(joinTexts(["камера|сервер", "вход"])).toBe("камера вход|сервер вход");
  expect(joinTexts(['"а|б"', ""])).toBe('"а|б"');
});

test("Backspace убирает последнее условие", () => {
  const c = withValue({ ...START, texts: ["вход"] }, "kind", "x", "not");
  expect(withoutLast(c).texts).toEqual([]);
  expect(withoutLast(withoutLast(c))).toEqual(START);
});

test("ввод: слово поля, отрицание, незнакомое слово", () => {
  const words = {
    not: "не,not",
    scopes: { camera: "камера", server: "сервер", object: "", user: "кто,user", kind: "", level: "" },
  };
  expect(parseInput("кто: ro", words)).toEqual({ text: "ro", scope: "user", not: false, unknown: null });
  expect(parseInput("не root", words)).toMatchObject({ text: "root", not: true });
  expect(isPending(parseInput("-root", words))).toBe(true);
  expect(parseInput("дом: 1", words)).toMatchObject({ unknown: "дом", scope: null });
  expect(isPending(parseInput("вход", words))).toBe(false);
});
