import { createContext, type PointerEvent, type RefCallback } from "react";
import type { StepOption } from "../editor/StepKind";
import type { Slot, WhyNot } from "../stepTree";

/** Правка схемы: добавить, открыть, перенести и убрать шаг. Нет её — схема только показывает. */
export interface SchemeEdit {
  /** Номер шага, который встанет в это место: «3Б.2» */
  numberAt: (slot: Slot) => string;
  options: (slot: Slot) => readonly StepOption[];
  add: (slot: Slot, option: string) => void;
  open: (path: string) => void;
  remove: (path: string) => void;
  /** Выбрать новое место шага щелчком или с клавиатуры */
  carry: (path: string) => void;
  /** Перенести мышью */
  grab: (path: string, e: PointerEvent<HTMLElement>) => void;
  /** Шаг, который переносят */
  moving: { path: string; by: "mouse" | "choice" } | null;
  why: (slot: Slot) => WhyNot | null;
  /** Место, на которое шаг встанет, если отпустить мышь */
  over: string | null;
  place: (slot: Slot) => void;
  /** Место запоминает, где оно на экране */
  spot: (slot: Slot) => RefCallback<HTMLElement>;
  /** Шаг, который только что встал на место: берёт фокус и моргает */
  fresh: { path: string; take: RefCallback<HTMLElement> } | null;
}
export const SchemeEditContext = createContext<SchemeEdit | null>(null);
