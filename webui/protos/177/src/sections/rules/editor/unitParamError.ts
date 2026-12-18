import { createContext, useContext } from "react";

/** Отказ сервера по параметру команды: шаг, ключ и причина (params.reason). */
export interface ParamRefusal {
  step: number;
  key: string;
  reason: string;
}
const FIELD = /^\/?steps\/(\d+)\/params\/parameters\/(.+)$/;
/** Отказ сервера, если он про параметр команды верхнего шага. */
export function refusalOf(field: string | undefined, reason: unknown): ParamRefusal | null {
  const found = FIELD.exec(field ?? "");
  return found?.[1] && found[2]
    ? { step: Number(found[1]), key: found[2], reason: typeof reason === "string" ? reason : "" }
    : null;
}

export const ParamRefusalContext = createContext<ParamRefusal | null>(null);
export const useParamRefusal = () => useContext(ParamRefusalContext);
