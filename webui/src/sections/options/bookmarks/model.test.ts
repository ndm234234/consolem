import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { categoriesOf, isCategory, nameLimit, problemOf, refusalKey, removedTwin, twinOf } from "./model";

const domain = (categories?: Record<string, { name: string } | null>) =>
  ({ uid: "d", kind: "domain", properties: categories ? { bookmarks: { categories } } : {} }) as unknown as Unit;
const saved = domain({ b: { name: "Кража" }, a: { name: "Причина 10" }, c: { name: "Причина 2" } });
const pick = (list: ReturnType<typeof categoriesOf>, id: string) => {
  const found = list.find((c) => c.id === id);
  if (!found) throw new Error(`Нет категории ${id}`);
  return found;
};

test("список: новые первыми, последняя введённая сверху; остальные — по названию на сервере", () => {
  const now = domain({
    a: { name: "Архив" },
    b: { name: "Кража" },
    c: { name: "Причина 2" },
    n1: { name: "Драка" },
    n2: { name: "Авария" },
  });
  expect(categoriesOf(saved, now).map((c) => [c.name, c.saved])).toEqual([
    ["Авария", undefined],
    ["Драка", undefined],
    ["Кража", "Кража"],
    ["Причина 2", "Причина 2"],
    ["Архив", "Причина 10"],
  ]);
});
test("удалённая остаётся в списке с прежним названием, добавленная и удалённая — нет", () => {
  const list = categoriesOf(saved, domain({ a: { name: "Причина 10" }, b: null, c: { name: "Причина 2" }, n: null }));
  expect(list).toHaveLength(3);
  expect(pick(list, "b")).toEqual({ id: "b", saved: "Кража", name: "Кража", removed: true });
});
test("у домена категорий нет — список пустой", () => {
  expect(categoriesOf(domain(), domain())).toEqual([]);
});

test("название занято без учёта регистра и пробелов; удалённая его освободила", () => {
  const list = categoriesOf(saved, saved);
  expect(twinOf(" кража ", list)?.id).toBe("b");
  expect(twinOf("Кража", list, "b"), "сама себе не повтор").toBeUndefined();
  const without = categoriesOf(saved, domain({ a: { name: "Причина 10" }, b: null, c: { name: "Причина 2" } }));
  expect(twinOf("Кража", without)).toBeUndefined();
  expect(removedTwin("КРАЖА", without)?.id).toBe("b");
  expect(removedTwin("Кража", list)).toBeUndefined();
});

test("ошибка — только у названия, которое ввели здесь", () => {
  const list = categoriesOf(
    saved,
    domain({ a: { name: "Кража" }, b: { name: "Кража" }, c: { name: " " }, n: { name: "Драка" } }),
  );
  expect(problemOf(pick(list, "a"), list)).toBe("twin");
  expect(problemOf(pick(list, "b"), list), "её название с сервера").toBeNull();
  expect(problemOf(pick(list, "c"), list)).toBe("blank");
  expect(problemOf(pick(list, "n"), list)).toBeNull();
  const gone = categoriesOf(saved, domain({ a: null, b: { name: "Кража" }, c: { name: "Причина 2" } }));
  expect(problemOf(pick(gone, "a"), gone), "удалённую не проверяем").toBeNull();
});

test("отказ сервера: повтор и пустое название — своими словами, прочее — общими", () => {
  const refusal = (reason: string) => refusalKey({ code: "VALIDATION_FAILED", params: { reason } });
  expect(refusal("duplicate")).toBe("marks.err.twin");
  expect(refusal("blank")).toBe("marks.err.blank");
  expect(refusal("badId")).toBeNull();
  expect(refusalKey({ code: "VALIDATION_FAILED" })).toBeNull();
});

test("правка категории — путь внутри списка, а не сам список и не длина", () => {
  expect(isCategory(["properties", "bookmarks", "categories", "a"])).toBe(true);
  expect(isCategory(["properties", "bookmarks", "categories"])).toBe(false);
  expect(isCategory(["properties", "bookmarks", "maxHours"])).toBe(false);
});

test("предел длины названия — из схемы; схема его не назвала — предела нет", () => {
  const name = { type: "string", maxLength: 64 } as const;
  const categories = { type: "object", additionalProperties: { type: "object", properties: { name } } };
  expect(nameLimit({ properties: { bookmarks: { properties: { categories } } } })).toBe(64);
  expect(nameLimit({})).toBeUndefined();
});
