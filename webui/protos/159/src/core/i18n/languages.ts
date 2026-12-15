import type ru from "../../../lang/ru.json";
import enFile from "../../../lang/en.json?url";
import serverFile from "../../../lang/server/en.json?url";
import ruFile from "../../../lang/ru.json?url";

export type MessageKey = keyof typeof ru;
export type Messages = Partial<Record<MessageKey, string>>;

export interface Language {
  code: string;
  /** Как язык называет себя сам */
  name: string;
  dir: "ltr" | "rtl";
  load: () => Promise<Messages>;
}

// Прототип 159: «Между камерами» — это правила, а не сценарии. При переносе строки идут в lang/ru.json и lang/en.json
const RU: Messages = {
  "rules.between": "Правила между камерами",
  "rules.between.sub":
    "Событие на камере одного кластера запускает действие на камере другого кластера. Эти правила хранит домен, поэтому их нет в общем списке правил",
  "rules.between.list": "Правила",
  "rules.between.add": "Правило",
  "rules.between.new": "Новое правило",
  "rules.between.one": "Правило",
  "rules.between.none": "Правил нет",
  "rules.between.enabled": "Включено",
  "rules.between.off": "выключено",
  "rules.between.saved": "Правило записано",
  "rules.between.deleteTitle": "Удалить правило?",
  "rules.between.deleteText": "«{name}»: консоль удалит только это правило. Камеры и другие правила останутся.",
  "rules.plan.between": "Правило между камерами",
  "rules.checkAll":
    "{n, plural, =0 {Проверить всё} one {Проверить всё (# замечание)} few {Проверить всё (# замечания)} other {Проверить всё (# замечаний)}}",
  "rules.check": "Проверка правил и сценариев",
  "rules.check.sum":
    "Проверено правил и сценариев: {n}. {found, plural, =0 {Замечаний нет} one {# замечание} few {# замечания} other {# замечаний}}",
  "rules.check.hint":
    "Проверка ничего не изменяет. Чтобы исправить правило или сценарий, открыть его по ссылке и изменить в карточке.",
};
const EN: Messages = {
  "rules.between": "Rules between cameras",
  "rules.between.sub":
    "An event on a camera of one cluster starts an action on a camera of another cluster. The domain keeps these rules, so they are not in the general list of rules",
  "rules.between.list": "Rules",
  "rules.between.add": "Rule",
  "rules.between.new": "New rule",
  "rules.between.one": "Rule",
  "rules.between.none": "No rules",
  "rules.between.saved": "Rule saved",
  "rules.between.deleteTitle": "Delete the rule?",
  "rules.between.deleteText": "“{name}”: only this rule will be deleted. Cameras and other rules will stay.",
  "rules.plan.between": "Rule between cameras",
  "rules.checkAll":
    "{n, plural, =0 {Check everything} one {Check everything (# finding)} other {Check everything (# findings)}}",
  "rules.check": "Check of rules and scenarios",
  "rules.check.sum":
    "Rules and scenarios checked: {n}. {found, plural, =0 {No findings} one {# finding} other {# findings}}",
  "rules.check.hint":
    "The check changes nothing. To correct a rule or a scenario, open it with the link and change it in the card.",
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
