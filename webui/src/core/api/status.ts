import { createStore } from "zustand/vanilla";
import type { SourceUnavailable } from "./gen/contract.schemas";

interface ApiStatus {
  /** 401: сессии нет */
  loggedOut: boolean;
  /** Чтение ждёт повтора после 503: через сколько секунд, запускается ли бэкенд; n — номер ожидания, растёт с каждым повтором */
  waiting: { sec: number; starting: boolean; n: number } | null;
  /** Источники, которые не ответили последнему чтению объектов или дерева */
  unavailable: SourceUnavailable[] | null;
  /** Язык подписей сервера (Accept-Language) */
  lang: string;
}

/** Состояние связи с сервером: пишет клиент, показывает оболочка. */
export const apiStatus = createStore<ApiStatus>(() => ({
  loggedOut: false,
  waiting: null,
  unavailable: null,
  lang: "ru",
}));
