import { createStore } from "zustand/vanilla";

/**
 * Консоль уже выходит: человек о правках ответил или его нет у экрана. 401 после закрытия сессии — не «сессия
 * закончилась», а браузер о правках не спрашивает (useExit.tsx, Console.tsx).
 */
export const leaving = createStore(() => ({ on: false }));
