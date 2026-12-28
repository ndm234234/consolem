import { createStore } from "zustand/vanilla";
import { uuid } from "../core/uuid";

export interface Toast {
  id: string;
  text: string;
  /** Сколько раз подряд сказали то же */
  count: number;
  action?: { label: string; run: () => void; secs?: number };
}
export const toasts = createStore<{ list: Toast[] }>(() => ({ list: [] }));
/** Прочесть один знак: около 16 знаков в секунду, как у субтитров */
const READ_MS = 60;
/** Сколько уведомление видно: секунда, чтобы его заметить, и время, чтобы прочесть. От 2 до 10 секунд. */
export const showMs = (text: string) => Math.min(Math.max(1000 + text.length * READ_MS, 2000), 10_000);

export function hideToast(id: string) {
  toasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) }));
}
/** Уведомление внизу экрана; с кнопкой ведёт отсчёт само. Тот же текст — не новая строка, а «×2». */
export function toast(text: string, action?: Toast["action"]) {
  const id = uuid();
  toasts.setState(({ list }) => {
    const same = list.find((t) => t.text === text);
    const count = (same?.count ?? 0) + 1;
    return { list: [...list.filter((t) => t !== same), { id, text, count, ...(action && { action }) }] };
  });
  if (!action) setTimeout(() => hideToast(id), showMs(text));
  return id;
}
/** Уведомление, которое держится, пока его не снимут (hideToast): состояние, а не событие. */
export function note(text: string) {
  const id = uuid();
  toasts.setState(({ list }) => ({ list: [...list.filter((t) => t.text !== text), { id, text, count: 1 }] }));
  return id;
}
