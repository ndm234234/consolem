import type { ListUnits200, Unit } from "../api/gen/contract.schemas";
import { compareText } from "../i18n/compare";

export const byName = (a: Unit, b: Unit) => compareText(a.name, b.name, true);

/**
 * Домены после нового чтения: прежние — на своих местах, новые — за ними по имени. Первый открыт, пока ничего не выбрали,
 * и в формах стоит по умолчанию: другой администратор добавил или переименовал домен — открытое не сменяется.
 * Часть системы не ответила — прежний домен, которого нет в ответе, остаётся: он не удалён.
 */
export function keepPlaces(known: readonly Unit[], { items, unavailable }: ListUnits200): Unit[] {
  const read = new Set(items.map((d) => d.uid));
  const silent = unavailable ? known.filter((d) => !read.has(d.uid)) : [];
  const places = new Map(known.map((d, i) => [d.uid, i]));
  const placeOf = ({ uid }: Unit) => places.get(uid) ?? places.size;
  return [...items, ...silent].toSorted((a, b) => placeOf(a) - placeOf(b) || byName(a, b));
}
