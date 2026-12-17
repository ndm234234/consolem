import { createContext } from "react";

/** Мастер, в котором открыт план: низ для его кнопок и «план отправляют». Нет — план открыт отдельным окном. */
export const PlanSlot = createContext<{ foot: HTMLElement | null; onBusy: (busy: boolean) => void } | null>(null);
