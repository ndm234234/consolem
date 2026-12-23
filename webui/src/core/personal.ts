import { createStore } from "zustand/vanilla";
import { learning } from "./learn/mode";
import { embedded, place, searchApi } from "./place/place";
import { isSecretName } from "./secret";
import { uuid } from "./uuid";

// Неприменённые правки, черновики мастеров и разговоры с Ассистентом живут, пока открыта вкладка (sessionStorage):
// перезагрузку переживают, «Выйти» и закрытую вкладку — нет. Компьютер бывает общим, а в них — конфигурация системы.
// Паролей и ключей здесь нет: мастер просит ввести их снова. Настройки самого браузера (тема, ширина панелей) —
// core/stored.ts.

const KEYS = [
  "cfg.archiveWizard",
  "cfg.detWizard",
  "cfg.wz.access",
  "cfg.wz.license",
  "cfg.wz.newRule",
  "cfg.wz.object",
  "cfg.wz.servers",
  "consolem.next.assist",
  "consolem-assist-code",
  "consolem.webui.draft",
] as const;
type Key = (typeof KEYS)[number];

/** Чьи записи во вкладке и после какого выхода они начаты: «userId метка». */
const OWNER = "consolem.personal";
const user = createStore<{ id: string | null }>(() => ({ id: null }));

/** Хранилище браузера закрыто или полно: личное доживёт до перезагрузки. */
function quietly<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}
const clear = () =>
  quietly(() => {
    for (const key of [...KEYS, OWNER]) sessionStorage.removeItem(key);
  });

/** Где вкладки видят, что в одной из них вышли: у каждого сервера своё. Встроенный сервер у каждой вкладки свой. */
const leftKey = () => (embedded() ? null : `consolem.left@${searchApi() ?? place().api}`);
/** Метка последнего «Выйти» в этом браузере. */
const lastLeft = () =>
  quietly(() => {
    const key = leftKey();
    return key && localStorage.getItem(key);
  }) ?? "";
/** Человек вышел: остальные вкладки уходят вслед, а запись, которую браузер вернёт с закрытой вкладкой, — чужая. */
export const tellLeft = () =>
  quietly(() => {
    const key = leftKey();
    if (key) localStorage.setItem(key, uuid());
  });
/** В другой вкладке вышли. Возвращает «перестать слушать». */
export function onLeft(run: () => void): () => void {
  const heard = (e: StorageEvent) => {
    if (e.key !== null && e.key === leftKey()) run();
  };
  window.addEventListener("storage", heard);
  return () => {
    window.removeEventListener("storage", heard);
  };
}
/** Вкладку восстановил браузер, а человек с тех пор вышел: её записи убираем до входа. */
export const dropLeft = () =>
  quietly(() => {
    const owner = sessionStorage.getItem(OWNER);
    if (!learning && owner !== null && !owner.endsWith(` ${lastLeft()}`)) clear();
  });

/** Прежние версии держали личное в localStorage, вместе с паролями: «ключ» и «ключ@userId». Убираем при запуске. */
export const dropOld = () =>
  quietly(() => {
    const names = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
    for (const name of names)
      if (name === OWNER || KEYS.some((key) => name === key || name.startsWith(`${key}@`)))
        localStorage.removeItem(name);
  });

/** Кто вошёл. Зовут до первого экрана консоли (meQuery): пока пользователь неизвестен, личного нет. */
export function setUser(id: string) {
  if (user.getState().id === id) return;
  // Показ «Обучения» идёт в той же вкладке: записей человека он не видит и не трогает
  if (!learning)
    quietly(() => {
      const owner = `${id} ${lastLeft()}`;
      // В той же вкладке вошёл другой человек, или этот с тех пор выходил
      if (sessionStorage.getItem(OWNER) !== owner) clear();
      sessionStorage.setItem(OWNER, owner);
    });
  user.setState({ id });
}
/** Человек вышел: его записей в браузере не остаётся, и новых до следующего входа нет. */
export function dropPersonal() {
  if (!learning) clear();
  user.setState({ id: null });
}

/** Да или нет — признак («пароль вводили»), а не сам пароль; пустая строка — поле, которое ждёт пароля. */
const noSecret = (name: string, value: unknown) =>
  isSecretName(name) && typeof value !== "boolean" && value !== "" ? undefined : value;
const isOpen = () => !learning && user.getState().id !== null;
export const readPersonal = (key: Key): unknown =>
  isOpen() ? quietly(() => JSON.parse(sessionStorage.getItem(key) ?? "null") as unknown) : null;
/** null — убрать. Поле с именем пароля или ключа не пишем никогда; остальные секреты убирает сам мастер. */
export function writePersonal(key: Key, value: unknown) {
  if (!isOpen()) return;
  quietly(() => {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value, noSecret));
  });
}
/** Пользователь стал известен, сменился без перезагрузки («Войти как») или вышел: перечитать своё. */
export const onUser = (read: () => void) => user.subscribe(read);
