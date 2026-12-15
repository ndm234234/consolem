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

// Прототип 160: правка блока вне плана. При переносе строки идут в lang/ru.json и lang/en.json
const NEW = {
  "block.held": "<b>{n, plural, one {В # блоке} other {В # блоках}} правки не в плане</b>",
  "block.addAll": "Добавить все в план",
  "block.inPlan": "В плане",
  "block.unplan": "Убрать из плана",
  "block.unplanHint": "Консоль вернёт значения, которые сейчас на сервере",
  "block.stay":
    "{n, plural, one {Правки # блока} other {Правки # блоков}} не в плане: {names}. Они останутся в карточке.",
  "tree.held": "не в плане",
  "tree.nameHeld": "Имя ещё не в плане. На сервере: «{name}»",
  "tree.heldHint": "В карточке есть правки, которых нет в плане",
};
const RU: Messages = {
  ...NEW,
  "sections.unfinished": "На этой вкладке есть правки не в плане",
  "cam.cfg.editing": "Сначала добавьте правки блоков в план или отмените их.",
};
const EN: Messages = {
  "block.held": "<b>{n, plural, one {# block has} other {# blocks have}} changes that are not in the plan</b>",
  "block.addAll": "Add all to plan",
  "block.inPlan": "In plan",
  "block.unplan": "Remove from plan",
  "block.unplanHint": "The console will restore the values that are on the server now",
  "block.stay":
    "Changes of {n, plural, one {# block} other {# blocks}} are not in the plan: {names}. They will stay in the card.",
  "tree.held": "not in plan",
  "tree.nameHeld": "The name is not in the plan yet. On the server: “{name}”",
  "tree.heldHint": "The card has changes that are not in the plan",
  "sections.unfinished": "This tab has changes that are not in the plan",
  "cam.cfg.editing": "First add the changes of the blocks to the plan or cancel them.",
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
