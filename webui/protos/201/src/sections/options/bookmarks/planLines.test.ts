import { expect, test } from "vitest";
import type { ProblemError, Unit } from "../../../core/api/gen/contract.schemas";
import type { PlanRow } from "../../../core/draft/draft";
import { categoryLine, categoryWords } from "./planLines";

type T = Parameters<typeof categoryLine>[1];
/** Ключ и подстановки: слова проверяют сценарии. */
const t = ((key: string, values: Record<string, unknown> = {}) =>
  [key, ...Object.entries(values).map(([k, v]) => `${k}=${String(v)}`)].join(" ")) as T;
const PAGE = "page=opt.page.marks";
const path = ["properties", "bookmarks", "categories", "a"];
const row = (from: unknown, to: unknown) => ({ path, from, to }) as PlanRow;
const unit = { uid: "d", properties: { bookmarks: { categories: { a: { name: "Кража" } } } } } as unknown as Unit;
const words = { t } as unknown as Parameters<typeof categoryWords.planError>[2];
const refused = (field: string, params?: Record<string, unknown>) =>
  categoryWords.planError(unit, { code: "VALIDATION_FAILED", field, params } as ProblemError, words);

test("строка плана: добавить, переименовать, удалить", () => {
  expect(categoryLine(row(undefined, { name: "Драка" }), t)).toEqual({
    label: `marks.plan.category ${PAGE} name=Драка`,
    from: "marks.plan.none",
    to: "marks.plan.added",
  });
  expect(categoryLine(row({ name: "Кража" }, { name: "Хищение" }), t)).toEqual({
    label: `marks.plan.rename ${PAGE} name=Кража`,
    from: "Кража",
    to: "Хищение",
  });
  expect(categoryLine(row({ name: "Кража" }, null), t)).toEqual({
    label: `marks.plan.category ${PAGE} name=Кража`,
    from: "marks.plan.there",
    to: "marks.plan.removed",
  });
});

test("общий план: подпись без кода категории, значение — название или «Нет в списке», длина — в часах", () => {
  expect(categoryWords.planText(path, undefined, t)).toEqual({ label: { text: `marks.plan.one ${PAGE}` } });
  expect(categoryWords.planText(["properties", "bookmarks", "maxHours"], undefined, t)).toEqual({});
  expect(categoryWords.planWords.bookmarks({ name: "Кража" }, t)).toBe("Кража");
  expect(categoryWords.planWords.bookmarks(null, t)).toBe("marks.plan.none");
  expect(categoryWords.planWords.bookmarks(24, t)).toBe("cam.hour n=24");
});

test("отказ сервера называет категорию и причину; о чужом поле и незнакомой причине говорят общие слова", () => {
  const at = "/properties/bookmarks/categories/a/name";
  expect(refused(at, { reason: "duplicate", name: "Хищение" })).toEqual({
    field: `marks.plan.category ${PAGE} name=Хищение`,
    why: "marks.err.twin",
  });
  expect(refused(at, { reason: "blank" })).toEqual({
    field: `marks.plan.category ${PAGE} name=Кража`,
    why: "marks.err.blank",
  });
  expect(refused(at.replace("/a/", "/new/"), { reason: "blank" })?.field).toBe(`marks.plan.one ${PAGE}`);
  expect(refused(at, { reason: "badId" })).toBeNull();
  expect(refused("/properties/keep/eventsDays", { reason: "blank" })).toBeNull();
});
