import { ApiError } from "./problem";

/** Ответа нет или он не сервера (5xx): выполнил ли сервер запрос, неизвестно. */
export const isLost = (e: unknown) => !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
