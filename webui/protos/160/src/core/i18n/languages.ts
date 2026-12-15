import type ru from "../../../lang/ru.json";
import enFile from "../../../lang/en.json?url";
import serverFile from "../../../lang/server/en.json?url";
import ruFile from "../../../lang/ru.json?url";

export type MessageKey = keyof typeof ru | keyof typeof NEW;
export type Messages = Partial<Record<MessageKey, string>>;

export interface Language {
  code: string;
  /** Как язык называет себя сам */
  name: string;
  dir: "ltr" | "rtl";
  load: () => Promise<Messages>;
}

// Прототип 160: правки блока. При переносе строки идут в lang/ru.json и lang/en.json
const NEW = {
  "plan.cleared":
    "План очищен: {n, plural, one {# изменение} few {# изменения} many {# изменений} other {# изменения}}",
  "plan.clearedOf":
    "План «{name}» очищен: {n, plural, one {# изменение} few {# изменения} many {# изменений} other {# изменения}}",
  "card.droppedOf": "{what}: «{name}»",
  "plan.cut": "Убрать из плана",
  "plan.cutOf": "Убрать из плана: {name}",
  "block.inPlan": "В плане",
  "block.undoHint": "Консоль уберёт изменения блока из плана и вернёт значения с сервера",
};
const RU: Messages = {
  ...NEW,
  "sections.unfinished": "На этой вкладке есть изменения",
};
const EN: Messages = {
  "plan.cleared": "Plan cleared: {n, plural, one {# change} other {# changes}}",
  "plan.clearedOf": "Plan of “{name}” cleared: {n, plural, one {# change} other {# changes}}",
  "card.droppedOf": "{what}: “{name}”",
  "plan.cut": "Remove from plan",
  "plan.cutOf": "Remove from plan: {name}",
  "block.inPlan": "In plan",
  "block.undoHint":
    "The console will remove the changes of the block from the plan and restore the values from the server",
  "sections.unfinished": "This tab has changes",
};

/** Новый язык — файл в lang/ и строка здесь. Русский и английский полные, остальные могут быть неполными. */
export const LANGUAGES: Language[] = [
  { code: "ru", name: "Русский", dir: "ltr", load: async () => ({ ...(await read(ruFile)), ...RU }) },
  { code: "en", name: "English", dir: "ltr", load: async () => ({ ...(await read(enFile)), ...EN }) },
];
// Учебный язык справа налево — только в сборке для проверок (vite --mode e2e)
if (__TEST_LANGUAGES__) {
  LANGUAGES.push({
    code: "ar-XB",
    name: "Учебный",
    dir: "rtl",
    load: async () => (await import("./pseudo")).pseudoRtl(await read(enFile)),
  });
}

// Словарь — данные, а не код: полмегабайта JSON браузер разбирает быстрее, чем столько же кода
async function read(file: string): Promise<Messages> {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return (await answer.json()) as Messages;
}

export function findLanguage(code: string | null, list = LANGUAGES): Language {
  const found = list.find((l) => l.code === code) ?? list[0];
  if (!found) throw new Error("Список языков пуст");
  return found;
}

/** Строки языка; чего в нём нет — по-английски. Подписи сервера — тоже: учебный сервер говорит только по-русски. */
export async function loadMessages(language: Language): Promise<Messages> {
  if (language.code === "ru") return language.load();
  const readEnglish = async () => (language.code === "en" ? {} : read(enFile));
  const [server, spare, own] = await Promise.all([read(serverFile), readEnglish(), language.load()]);
  return { ...server, ...spare, ...own };
}
