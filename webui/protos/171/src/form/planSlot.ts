import { createContext } from "react";

/** Низ мастера, куда план ставит свои кнопки; undefined — план открыт отдельным окном. */
export const PlanSlot = createContext<HTMLElement | null | undefined>(undefined);
