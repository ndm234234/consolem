// Общее для всех, кто входит из этого браузера. Личное (черновики, разговоры) — core/personal.ts.

/** Что лежит в хранилище браузера; нет или не читается — null. */
export function readStored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
  } catch {
    return null;
  }
}

/** Положить в хранилище браузера; null — убрать. */
export function writeStored(key: string, value: unknown, replace?: (key: string, value: unknown) => unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value, replace));
  } catch {
    // Хранилище закрыто или полно: значение доживёт до перезагрузки
  }
}
