/** Наибольший лимит подключений, как в Axxon One. 0 — без лимита. */
export const MAX_SESSIONS = 1_000_000_000;
export const sessionCount = (text: string) => Math.min(MAX_SESSIONS, Math.max(0, Math.round(Number(text) || 0)));
