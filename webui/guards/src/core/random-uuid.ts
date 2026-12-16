/** Нарушение: по HTTP в браузере нет crypto.randomUUID. */
export const newId = () => crypto.randomUUID();
