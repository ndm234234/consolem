import words from "./words.json";
import type { Choice } from "./plan";

// Группы видов на шаге «Что создать» (прототип 152): по задаче человека, а не по источнику. В контракте категорий
// вида нет — таблица клиента. Вид вне таблицы — в «Другие», встроенный — в «Встроенные в камеру»,
// правило ONVIF Profile M — в свою группу
export const GROUPS = [
  { id: "move", keys: ["s:motion", "s:linecross", "a:wrongDirection", "a:stoppedObject"] },
  { id: "people", keys: ["a:fight", "a:pose", "s:crowd", "a:queue", "a:ppe", "a:humanTracker"] },
  { id: "items", keys: ["s:abandoned", "s:disappeared", "a:unattendedMoney", "a:objectPresence", "a:floatingObjects"] },
  { id: "ident", keys: ["a:faceVA", "a:faceVL", "a:faceTV", "s:lpr", "a:vehicleRR", "a:barcode"] },
  { id: "count", keys: ["a:visitorsCounter", "a:peopleCounter", "a:neuralCounter", "a:heatmap"] },
  { id: "env", keys: ["a:fireSmoke", "a:waterLevel", "a:audio"] },
  { id: "cam", keys: ["a:sceneChange", "s:privacy", "a:operatorControl"] },
  { id: "onCam", keys: [] },
  { id: "other", keys: [] },
  { id: "pm", keys: [] },
] as const;
export type GroupId = (typeof GROUPS)[number]["id"];
const ORDER: readonly string[] = GROUPS.flatMap((g) => g.keys);

/** Группа вида. */
export function groupOf({ key, option }: Choice): GroupId {
  if (option) return option.profileM ? "pm" : "onCam";
  return GROUPS.find((g) => (g.keys as readonly string[]).includes(key))?.id ?? "other";
}
/** Порядок в группе: по таблице, частые виды первыми; встроенные — как их сообщила камера. */
export const orderOf = ({ key }: Choice) => {
  const i = ORDER.indexOf(key);
  return i < 0 ? ORDER.length : i;
};

// Слова, по которым поиск находит вид: бытовые названия и английские имена Axxon One (words.json). Не подписи: на экран не идут
export const SYNONYMS: Readonly<Record<string, string>> = words.synonyms;

/** Виды с описанием словами: ключ словаря det.wz.desc.<код>. */
export const DESCRIBED = [
  "motion",
  "linecross",
  "wrongDirection",
  "stoppedObject",
  "abandoned",
  "disappeared",
  "crowd",
  "lpr",
  "privacy",
] as const;
export type Described = (typeof DESCRIBED)[number];
export const describedOf = ({ key, option }: Choice): Described | undefined =>
  option ? undefined : DESCRIBED.find((code) => key.slice(2) === code);

/** Слово запроса находит слово текста по основе: «встречное» — «встречный». */
export function stemHit(query: string, text: string): boolean {
  const parts = text
    .toLowerCase()
    .split(/[^a-zа-яё0-9]+/)
    .filter(Boolean);
  const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (
    asked.length > 0 &&
    asked.every((w) => {
      const stem = w.length > 4 ? w.slice(0, w.length > 6 ? -2 : -1) : w;
      return parts.some((x) => x.startsWith(stem));
    })
  );
}

const ALARM_NAMES = new RegExp(words.alarmNames, "i");
// Тревожные виды (решение пользователя 2026-12-11, D1): действие по умолчанию — «Записывать и поднять тревогу»
const ALARM: ReadonlySet<string> = new Set([
  "a:fight",
  "a:wrongDirection",
  "s:abandoned",
  "s:disappeared",
  "a:unattendedMoney",
  "a:fireSmoke",
  "a:sceneChange",
  "a:waterLevel",
  "a:pose",
  "a:ppe",
  "a:audio",
  "a:stoppedObject",
  "s:crowd",
]);
/** Тревожный вид: по таблице; встроенный — по виду шаблона или по имени («Вскрытие корпуса»). */
export function isAlarm({ key, option }: Choice): boolean {
  if (ALARM.has(key)) return true;
  if (!option) return false;
  return ["abandoned", "disappeared", "crowd"].includes(option.kind) || ALARM_NAMES.test(option.name);
}

// Виды аналитики без своих событий (x-events), у которых событие — other (api/README.md, «x-events»; решение D2)
const OTHER_EVENT: ReadonlySet<unknown> = new Set(["wrongDirection", "stoppedObject"]);
/** Вид поднимает событие other: правило слушает только новый детектор и ждёт его создания. */
export const firesOther = ({ values }: Pick<Choice, "values">) => OTHER_EVENT.has(values["analyticsKind"]);
