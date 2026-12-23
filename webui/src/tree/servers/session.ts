import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

// Сервер, через который вошла консоль, исключён: имя — в окне «Сессия закрыта»
const closed = createStore<{ by: string | null }>(() => ({ by: null }));
export const useSessionClosed = () => useStore(closed, (s) => s.by);

/** Вход через исключённый сервер больше не действует: куда идти, решает SessionClosed. */
export function showSessionClosed(server: string) {
  closed.setState({ by: server });
}
