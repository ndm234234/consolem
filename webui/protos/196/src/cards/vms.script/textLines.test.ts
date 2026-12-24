import { expect, test } from "vitest";
import { textLines } from "./textLines";

type T = Parameters<typeof textLines>[2];
/** Вместо слов — ключ и подстановки: слова проверяет словарь */
const t = ((key: string, vars?: object) => key + (vars ? JSON.stringify(vars) : "")) as T;
const only = (was: unknown, now: unknown) => {
  const [line, ...rest] = textLines(was, now, t);
  expect(rest).toEqual([]);
  return line;
};
const EMPTY = "script.plan.empty";
const at = (n: number, where: string) => `script.plan.line${JSON.stringify({ n, at: where })}`;

test("одна строка посреди текста: названа только она", () => {
  expect(only("a\nb\nc", "a\nB\nc")).toEqual({ label: at(1, "2"), from: "b", to: "B" });
});

test("вставка и удаление: чего не было — «пусто»", () => {
  expect(only("a\nc", "a\nb\nc")).toEqual({ label: at(1, "2"), from: EMPTY, to: "b" });
  expect(only("a\nb\nc", "a\nc")).toEqual({ label: at(1, "2"), from: "b", to: EMPTY });
  expect(only(undefined, "a\nb")).toEqual({ label: at(2, "1–2"), from: EMPTY, to: "a\nb" });
});

test("строка повторяется: начало и конец не считают её дважды", () => {
  expect(only("a\na", "a\na\na")).toEqual({ label: at(1, "3"), from: EMPTY, to: "a" });
  expect(only("a\na\na", "a")).toEqual({ label: at(2, "2–3"), from: "a\na", to: EMPTY });
});

test("длинная правка: пять строк и сколько осталось", () => {
  const long = Array.from({ length: 8 }, (_, i) => `x${String(i)}`).join("\n");
  expect(only("", long)).toEqual({
    label: at(8, "1–8"),
    from: EMPTY,
    to: `x0\nx1\nx2\nx3\nx4\nscript.plan.more${JSON.stringify({ n: 3 })}`,
  });
});

test("концы строк Windows: названа только изменённая строка", () => {
  expect(only("a\r\nb\r\nc", "a\nB\nc")).toEqual({ label: at(1, "2"), from: "b", to: "B" });
});
