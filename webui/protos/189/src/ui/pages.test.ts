import { expect, test } from "vitest";
import { matches, pageNumbers } from "./pages";

test("номера страниц: края, соседи и пропуски", () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  expect(pageNumbers(1, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
  expect(pageNumbers(10, 20)).toEqual([1, null, 9, 10, 11, null, 20]);
});

test("поиск: все слова в любых частях, пустой находит всё", () => {
  expect(matches("сервер 1.10", "Сервер — Офис", "192.168.1.10")).toBe(true);
  expect(matches("сервер склад", "Сервер — Офис")).toBe(false);
  expect(matches("", "что угодно")).toBe(true);
  expect(matches("hfcgbc", "Расписания")).toBe(true);
  expect(matches("елка", "Ёлка")).toBe(true);
});
