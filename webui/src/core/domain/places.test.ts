import { describe, expect, test } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { keepPlaces } from "./places";

const domain = (uid: string, name: string): Unit => ({
  uid,
  kind: "domain",
  name,
  parentId: null,
  version: "v1",
  properties: {},
});
const names = (list: Unit[]) => list.map((d) => d.name);

describe("домены после нового чтения", () => {
  const known = [domain("d1", "Центр"), domain("d2", "Юг")];

  test("первое чтение — по имени, числа по величине", () => {
    const items = [domain("d3", "Домен 10"), domain("d2", "Домен 2"), domain("d1", "Архив")];
    expect(names(keepPlaces([], { items }))).toEqual(["Архив", "Домен 2", "Домен 10"]);
  });

  test("новые и переименованные прежних не сдвигают", () => {
    const items = [domain("d4", "Восток"), domain("d3", "Архив"), domain("d2", "Аэропорт"), domain("d1", "Центр")];
    expect(names(keepPlaces(known, { items }))).toEqual(["Центр", "Аэропорт", "Архив", "Восток"]);
  });

  test("домена нет в ответе — он удалён; часть системы не ответила — остаётся на месте", () => {
    const items = [domain("d2", "Юг")];
    expect(names(keepPlaces(known, { items }))).toEqual(["Юг"]);
    const unavailable = [{ what: "server", id: "s1" }];
    expect(names(keepPlaces(known, { items, unavailable }))).toEqual(["Центр", "Юг"]);
  });
});
