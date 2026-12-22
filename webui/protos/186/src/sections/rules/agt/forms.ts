import type { AiAccount, AiAccountInput } from "./types";

// Что формы учётных записей отправляют на сервер

interface Range {
  min: number;
  max: number;
  /** Поле стёрли */
  usual: number;
}
/** Число из поля. Человек его не менял — остаётся записанное, даже если форма такого не предложила бы. */
export function numberOf(raw: string, was: number | undefined, { min, max, usual }: Range): number {
  const text = raw.trim();
  if (was !== undefined && text === String(was)) return was;
  const n = text === "" ? NaN : Math.trunc(Number(text));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : usual;
}

/** Что изменил человек: остального в запросе нет, и правка соседних полей из другого окна остаётся. */
export function changedOf<T extends object>(next: T, was: object | null): Partial<T> {
  if (!was) return next;
  const before = new Map(Object.entries(was));
  const same = (key: string, value: unknown) =>
    before.has(key) && JSON.stringify(before.get(key)) === JSON.stringify(value);
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => !same(key, value))) as Partial<T>;
}

type Way = Pick<AiAccountInput, "auth_method" | "vendor" | "base_url" | "proxy_url">;
const WAY = ["auth_method", "vendor", "base_url", "proxy_url"] as const;
/**
 * Секреты учётной записи ИИ. Пустое поле оставляет сохранённый. Сменили способ входа или адрес — секрет, который
 * выбранному способу не нужен, стирается: на новый адрес сервер его не отдаст, а ввести его заново в форме негде.
 */
export function aiSecrets(
  was: AiAccount | null,
  next: Way,
  typed: { secret: string; password: string },
): Pick<AiAccountInput, "auth_secret" | "auth_password_secret"> {
  const moved = was !== null && WAY.some((k) => was[k] !== next[k]);
  const value = (used: boolean, text: string, stored: boolean | undefined) => {
    if (used) return text.trim() || undefined;
    return moved && stored ? null : undefined;
  };
  const secret = value(next.auth_method === "key", typed.secret, was?.has_secret);
  const password = value(next.auth_method === "password", typed.password, was?.has_password);
  return {
    ...(secret !== undefined && { auth_secret: secret }),
    ...(password !== undefined && { auth_password_secret: password }),
  };
}
