import { createStore } from "zustand/vanilla";
import { readStored, writeStored } from "./stored";

// Личное в хранилище браузера: черновики мастеров и разговоры с Ассистентом. Компьютер бывает общим, поэтому у каждого
// пользователя своя запись, «ключ@userId». Настройки самого браузера (тема, ширина панелей) — core/stored.ts.

const KEYS = [
  "cfg.archiveWizard",
  "cfg.detWizard",
  "cfg.wz.access",
  "cfg.wz.license",
  "cfg.wz.newRule",
  "cfg.wz.object",
  "cfg.wz.servers",
  "consolem.next.assist",
] as const;
type Key = (typeof KEYS)[number];

/** Есть — записи прежних версий уже разобраны. */
const SPLIT = "consolem.personal";
const user = createStore<{ id: string | null }>(() => ({ id: null }));
const nameOf = (key: Key, id: string) => `${key}@${id}`;

/** Кто вошёл. Зовут до первого экрана консоли (meQuery): пока пользователь неизвестен, личного нет. */
export function setUser(id: string) {
  if (user.getState().id === id) return;
  // Прежние версии писали без пользователя. Чьё это, браузер не знает: один раз отдаём тому, кто вошёл первым
  if (readStored(SPLIT) === null) {
    for (const key of KEYS) {
      const old = readStored(key);
      writeStored(key, null);
      if (old !== null) writeStored(nameOf(key, id), old);
    }
    writeStored(SPLIT, true);
  }
  user.setState({ id });
}

export function readPersonal(key: Key): unknown {
  const { id } = user.getState();
  return id === null ? null : readStored(nameOf(key, id));
}
/** null — убрать. replace — как у JSON.stringify: секреты в браузер не пишут. */
export function writePersonal(key: Key, value: unknown, replace?: (key: string, value: unknown) => unknown) {
  const { id } = user.getState();
  if (id !== null) writeStored(nameOf(key, id), value, replace);
}
/** Пользователь стал известен или сменился без перезагрузки («Войти как»): перечитать своё. */
export const onUser = (read: () => void) => user.subscribe(read);
