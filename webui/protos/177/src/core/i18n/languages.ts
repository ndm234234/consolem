import type ru from "../../../lang/ru.json";
import enFile from "../../../lang/en.json?url";
import serverFile from "../../../lang/server/en.json?url";
import ruFile from "../../../lang/ru.json?url";
// Строки прототипа малы: Vite вставил бы их в страницу адресом data:, а политика CSP такое не читает
import unitEn from "./unit.en.json";
import unitRu from "./unit.ru.json";

export type MessageKey = keyof typeof ru | keyof typeof unitRu;
export type Messages = Partial<Record<MessageKey, string>>;

export interface Language {
  code: string;
  /** Как язык называет себя сам */
  name: string;
  dir: "ltr" | "rtl";
  load: () => Promise<Messages>;
}

/** Новый язык — файл в lang/ и строка здесь. Русский и английский полные, остальные могут быть неполными. */
export const LANGUAGES: Language[] = [
  {
    code: "ru",
    name: "Русский",
    dir: "ltr",
    load: async () => ({ ...(await read(ruFile)), ...unitRu }),
  },
  {
    code: "en",
    name: "English",
    dir: "ltr",
    load: async () => ({ ...(await read(enFile)), ...unitEn }),
  },
];
// Учебный язык справа налево — только в сборке для проверок (vite --mode e2e)
if (__TEST_LANGUAGES__) {
  LANGUAGES.push({
    code: "ar-XB",
    name: "Учебный",
    dir: "rtl",
    load: async () => (await import("./pseudo")).pseudoRtl({ ...(await read(enFile)), ...unitEn }),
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
  const readEnglish = async () => (language.code === "en" ? {} : { ...(await read(enFile)), ...unitEn });
  const [server, spare, own] = await Promise.all([read(serverFile), readEnglish(), language.load()]);
  return { ...server, ...spare, ...own };
}
