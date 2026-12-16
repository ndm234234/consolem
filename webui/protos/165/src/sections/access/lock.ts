import type { User } from "./model";

/** Сервер заблокировал пользователя после неверных паролей, и срок ещё идёт. */
export const isLocked = ({ lockedUntil }: Pick<User, "lockedUntil">, now: number) =>
  !!lockedUntil && Date.parse(lockedUntil) > now;
/** Блокировка без срока: контракт пишет её годом 9999. */
export const isForever = ({ lockedUntil }: Pick<User, "lockedUntil">) => !!lockedUntil?.startsWith("9999-");
