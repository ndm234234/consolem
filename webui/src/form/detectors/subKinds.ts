import type { Values } from "./family";

// ── Какие поддетекторы можно создать у детектора ──
// Правило сервера (vms.subdetector/1): поддетекторы принимают движение, номера и семейства «другого» вида; у лиц и
// контроля оператора — только линия, вход и пребывание; «Оставленный предмет» — только у трекера объектов.
// Точный список даёт сервер (getCreatable) в окне детектора; здесь — до ответа и для списка детекторов камеры

const HOSTS: ReadonlySet<unknown> = new Set([
  "tracker",
  "neural",
  "operatorControl",
  "pose",
  "ppe",
  "barcode",
  "humanTracker",
  "faceTV",
  "faceVA",
  "faceVL",
]);
const FACES: ReadonlySet<unknown> = new Set(["faceTV", "faceVA", "faceVL"]);
const ONLY: Readonly<Record<string, readonly string[]>> = {
  operatorControl: ["line", "enter", "dwell"],
  face: ["line", "enter", "dwell"],
};

/** Родитель поддетекторов: семейство по правилу сервера; null — поддетекторов не принимает. */
export function subHostOf({ detectorKind, analyticsKind }: Values): string | null {
  if (detectorKind === "motion" || detectorKind === "lpr") return detectorKind;
  if (detectorKind !== "other" || typeof analyticsKind !== "string" || !HOSTS.has(analyticsKind)) return null;
  return FACES.has(analyticsKind) ? "face" : analyticsKind;
}

/** Виды поддетекторов, которые у этого детектора можно создать, из всех видов схемы. */
export function subKindsOf(values: Values, all: readonly string[]): string[] {
  const host = subHostOf(values);
  if (host === null) return [];
  const only = ONLY[host];
  return all.filter((k) => (only ? only.includes(k) : k !== "abandoned" || host === "tracker"));
}

/** Запрос совпал с текстом по основе слов: «перех» находит «Переход», «встречное» — «встречный». Одна функция для
 * поиска видов мастера и заметки о поддетекторе. */
export function stemHit(query: string, text: string): boolean {
  const words = text
    .toLocaleLowerCase()
    .split(/[^a-zа-яё0-9]+/u)
    .filter(Boolean);
  const asked = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return (
    asked.length > 0 &&
    asked.every((w) => {
      const stem = w.length > 4 ? w.slice(0, w.length > 6 ? -2 : -1) : w;
      return words.some((x) => x.startsWith(stem));
    })
  );
}
