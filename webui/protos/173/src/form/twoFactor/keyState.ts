/** Что консоль знает о новом ключе пользователя. */
export type KeyState =
  /** На экране, серверу ещё не отправляли */
  | "ready"
  /** Действует */
  | "on"
  /** Ответа нет: сервер мог включить вход по коду с этим ключом */
  | "lost"
  /** Включён, а ответ на прошлый запрос не пришёл: скорее всего, ключ тот же */
  | "probably"
  /** Был включён раньше: действует прежний ключ, а не этот */
  | "already"
  | "missing"
  | "wrongCode"
  | "failed";

/** Ответ сервера о пользователе. Незнакомый итог контракт велит показывать как failed. */
export function afterAnswer(was: KeyState, result: string | undefined): KeyState {
  if (result === "ok") return "on";
  if (result === "alreadyEnabled") return was === "lost" || was === "probably" ? "probably" : "already";
  if (result === "userNotFound") return "missing";
  return result === "wrongCode" ? "wrongCode" : "failed";
}
/** Ключ действует или мог начать действовать: без него пользователь может не войти. */
export const inForce = (state: KeyState) => state === "on" || state === "lost" || state === "probably";
/** Этому пользователю вход по коду можно включить ещё раз. */
export const canSend = (state: KeyState) =>
  state === "ready" || state === "lost" || state === "wrongCode" || state === "failed";
