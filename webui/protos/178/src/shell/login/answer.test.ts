import { describe, expect, test } from "vitest";
import { chunks, commonRefusal, type Answer } from "./answer";

const text = (a: Answer) => [a.outcome, a.attemptsLeft, a.lockedUntil, a.reason].join("|");
const wrong = (attemptsLeft?: number): Answer => ({ outcome: "wrong", ...(attemptsLeft && { attemptsLeft }) });

describe("одна причина отказа на все домены", () => {
  test("все домены отказали с одним текстом — общая", () => {
    expect(commonRefusal([wrong(4), wrong(4)], text)).toEqual(wrong(4));
    expect(commonRefusal([{ outcome: "noAnswer" }, { outcome: "noAnswer" }], text)).toEqual({ outcome: "noAnswer" });
  });
  test("неверная пара с разным числом попыток — общая без попыток", () => {
    expect(commonRefusal([wrong(4), wrong(2)], text)).toEqual({ outcome: "wrong" });
  });
  test("разные ответы или разный текст одного ответа — причины остаются в строках", () => {
    expect(commonRefusal([wrong(), { outcome: "noAnswer" }], text)).toBeNull();
    expect(commonRefusal([wrong(), { outcome: "done" }], text)).toBeNull();
    const locked = (lockedUntil: string): Answer => ({ outcome: "locked", lockedUntil });
    expect(commonRefusal([locked("2026-12-23T10:00:00Z"), locked("2026-12-23T11:00:00Z")], text)).toBeNull();
  });
  test("один домен: общая только неверная пара", () => {
    expect(commonRefusal([wrong()], text)).toEqual({ outcome: "wrong" });
    expect(commonRefusal([{ outcome: "locked" }], text)).toBeNull();
  });
  test("ответов нет или домены ещё отвечают — причины нет", () => {
    expect(commonRefusal([], text)).toBeNull();
    expect(commonRefusal([{ outcome: "connecting" }, { outcome: "connecting" }], text)).toBeNull();
    expect(commonRefusal([{ outcome: "code" }, { outcome: "code" }], text)).toBeNull();
  });
});

test("адреса идут частями не длиннее предела сервера", () => {
  expect(chunks(["a", "b", "c"], 2)).toEqual([["a", "b"], ["c"]]);
  expect(chunks(["a"], 32)).toEqual([["a"]]);
  expect(chunks([], 32)).toEqual([]);
});
