import { expect, test } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { foldersOf } from "./useFolders";

const folder = (uid: string, name: string, parentId: string | null = null) => ({ uid, name, parentId }) as Unit;

// Сервер отдаёт папки в любом порядке: вложенная может прийти раньше своей
const folders = foldersOf([
  folder("f2", "Этаж 1", "b1"),
  folder("b2", "Склад"),
  folder("f1", "Этаж 1", "b2"),
  folder("b1", "Офис"),
  folder("r", "Приёмная", "f2"),
]);

test("путь, папка над ней и подпапки", () => {
  expect(folders.path("r")).toBe("Офис / Этаж 1 / Приёмная");
  expect(folders.above("r")).toBe("Офис / Этаж 1");
  expect(folders.above("b1")).toBe("");
  expect(folders.nested("b1").toSorted()).toEqual(["b1", "f2", "r"]);
  expect(folders.nested("b2").toSorted()).toEqual(["b2", "f1"]);
  expect(folders.path("нет такой")).toBe("");
});

test("в списке вложенная стоит под своей; по пути — одноимённые «Этаж 1» рядом со своим зданием", () => {
  expect(folders.list().map((f) => f.uid)).toEqual(["b2", "f1", "b1", "f2", "r"]);
  const byPath = ["b1", "b2", "f1", "f2", "r"].toSorted((a, b) => folders.order(a) - folders.order(b));
  expect(byPath).toEqual(["b1", "f2", "r", "b2", "f1"]);
});
