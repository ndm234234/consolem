import type { ProblemError, Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord, valueAt, type Path } from "../../../core/draft/draft";
import { compareText } from "../../../core/i18n/compare";
import type { MessageKey } from "../../../core/i18n/languages";
import type { FieldSchema } from "../../../form/schema";

const CATEGORIES: Path = ["properties", "bookmarks", "categories"];
export const categoryPath = (id: string): Path => [...CATEGORIES, id];
/** Правка категории закладок: у каждой своя, чтобы две вкладки не стирали правки друг друга. */
export const isCategory = (path: Path) =>
  path.length > CATEGORIES.length && CATEGORIES.every((key, i) => key === path[i]);

export interface Category {
  id: string;
  /** Название на сервере; нет — категория новая */
  saved: string | undefined;
  /** Название с правкой */
  name: string;
  removed: boolean;
}
export const nameIn = (value: unknown) =>
  isRecord(value) && typeof value["name"] === "string" ? value["name"] : undefined;
const listOf = (domain: Unit) => {
  const list = valueAt(domain, CATEGORIES);
  return isRecord(list) ? list : {};
};

/** Новые — первыми, под полем, где их вводят. Остальные — по названию на сервере: строка не уходит из-под курсора. */
export function categoriesOf(domain: Unit, drafted: Unit): Category[] {
  const [was, now] = [listOf(domain), listOf(drafted)];
  const old = Object.entries(was).map(([id, value]): Category => {
    const saved = nameIn(value) ?? id;
    return { id, saved, name: nameIn(now[id]) ?? saved, removed: !isRecord(now[id]) };
  });
  const added = Object.entries(now)
    .filter(([id, value]) => !(id in was) && isRecord(value))
    .map(([id, value]): Category => ({ id, saved: undefined, name: nameIn(value) ?? "", removed: false }));
  return [...added.toReversed(), ...old.toSorted((a, b) => compareText(a.saved ?? "", b.saved ?? "", true))];
}

const word = (name: string) => name.trim().toLowerCase();
/** Категория, которая уже носит это название. Удалённая название освободила. */
export const twinOf = (name: string, all: readonly Category[], id?: string) =>
  all.find((c) => !c.removed && c.id !== id && word(c.name) === word(name));
/** Категория, которую удалили в этом же плане: то же название её возвращает, а не заводит новую. */
export const removedTwin = (name: string, all: readonly Category[]) =>
  all.find((c) => c.removed && word(c.saved ?? "") === word(name));

/** Что не так с названием. О том, что лежит на сервере, человек не вводил — не жалуемся. */
export function problemOf(c: Category, all: readonly Category[]): "blank" | "twin" | null {
  if (c.removed || c.name === c.saved) return null;
  if (!c.name.trim()) return "blank";
  return twinOf(c.name, all, c.id) ? "twin" : null;
}

/** Отказ сервера по названию — теми же словами, что и своя проверка. null — общие слова. */
export function refusalKey({ params }: ProblemError): MessageKey | null {
  const reason = params?.["reason"];
  return reason === "duplicate" ? "marks.err.twin" : reason === "blank" ? "marks.err.blank" : null;
}

type MapSchema = FieldSchema & { additionalProperties?: FieldSchema };
/** Предел длины названия — из схемы вида. */
export const nameLimit = (domain: FieldSchema) => {
  const list: MapSchema | undefined = domain.properties?.["bookmarks"]?.properties?.["categories"];
  return list?.additionalProperties?.properties?.["name"]?.maxLength;
};
