import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

// ── Прототип 159: варианты слов и состояний ──
// Тексты прототипа — здесь и в файлах рядом, а не в словаре lang/: в консоль они попадут ключами.

export interface Noun {
  one: string;
  many: string;
  /** «Добавить …» */
  acc: string;
  /** «5 …» */
  genMany: string;
  /** «используется в …» */
  inMany: string;
}
/** Многошаговая работа целиком */
export const WHOLE = {
  scenario: { one: "Сценарий", many: "Сценарии", acc: "сценарий", genMany: "сценариев", inMany: "сценариях" },
  task: { one: "Задача", many: "Задачи", acc: "задачу", genMany: "задач", inMany: "задачах" },
  process: { one: "Процесс", many: "Процессы", acc: "процесс", genMany: "процессов", inMany: "процессах" },
} satisfies Record<string, Noun>;
/** То, что сценарий запускает: пакет с карточкой */
export const PART = {
  module: { one: "Модуль", many: "Модули", acc: "модуль", genMany: "модулей", inMany: "модулях" },
  action: { one: "Действие", many: "Действия", acc: "действие", genMany: "действий", inMany: "действиях" },
  job: { one: "Задание", many: "Задания", acc: "задание", genMany: "заданий", inMany: "заданиях" },
  step: { one: "Шаг", many: "Шаги", acc: "шаг", genMany: "шагов", inMany: "шагах" },
  work: { one: "Работа", many: "Работы", acc: "работу", genMany: "работ", inMany: "работах" },
  operation: { one: "Операция", many: "Операции", acc: "операцию", genMany: "операций", inMany: "операциях" },
} satisfies Record<string, Noun>;

/** Подпись второй кнопки создания */
export const OTHER = {
  other: () => "Другое",
  scenario: (whole: Noun) => `${whole.one} и другое`,
  create: () => "Создать другое",
} satisfies Record<string, (whole: Noun) => string>;

export type DataState = "usual" | "empty" | "many" | "long";
interface Proto {
  whole: keyof typeof WHOLE;
  part: keyof typeof PART;
  other: keyof typeof OTHER;
  data: DataState;
}
const query = new URLSearchParams(window.location.search);
const pick = <T extends string>(name: string, allowed: readonly T[], def: T): T =>
  allowed.find((x) => x === query.get(name)) ?? def;
export const proto = createStore<Proto>(() => ({
  whole: pick("whole", Object.keys(WHOLE) as (keyof typeof WHOLE)[], "scenario"),
  part: pick("part", Object.keys(PART) as (keyof typeof PART)[], "job"),
  other: pick("other", Object.keys(OTHER) as (keyof typeof OTHER)[], "scenario"),
  data: pick("state", ["usual", "empty", "many", "long"], "usual"),
}));
export const useProto = <T>(get: (s: Proto) => T) => useStore(proto, get);
export function useNouns(): { whole: Noun; part: Noun } {
  const whole = useProto((s) => s.whole);
  const part = useProto((s) => s.part);
  return { whole: WHOLE[whole], part: PART[part] };
}
/** 1 раунд, 2 раунда, 5 раундов */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}
