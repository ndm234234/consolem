import { createContext, useContext } from "react";

/** Отказ сервера по параметру команды: шаг, ключ и причина (params.reason). */
export interface ParamRefusal {
  step: number;
  key: string;
  reason: string;
}
const FIELD = /^\/?steps\/(\d+)\/params\/parameters\/(.+)$/;
const ANY = /\/params\/parameters\/(.+)$/;
/** Ключ параметра команды в отказе сервера: и у шага внутри ветки. */
export const refusedParam = (field: string | undefined): string | null => ANY.exec(field ?? "")?.[1] ?? null;
const REASONS = ["unknown", "type", "range", "option", "required"] as const;
/** Причина отказа, которую консоль знает; иначе other. */
export const refusedReason = (reason: unknown) => REASONS.find((r) => r === reason) ?? "other";

/** Отказ сервера, если он про параметр команды верхнего шага. */
export function refusalOf(field: string | undefined, reason: unknown): ParamRefusal | null {
  const found = FIELD.exec(field ?? "");
  return found?.[1] && found[2]
    ? { step: Number(found[1]), key: found[2], reason: typeof reason === "string" ? reason : "" }
    : null;
}

export const ParamRefusalContext = createContext<ParamRefusal | null>(null);
export const useParamRefusal = () => useContext(ParamRefusalContext);
