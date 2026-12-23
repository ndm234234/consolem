import { createContext, type PointerEvent, type ReactNode, type RefCallback } from "react";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import type { MenuEntry } from "../../../ui/Menu";
import type { StepOption } from "../editor/StepKind";
import type { Slot, WhyNot } from "../stepTree";
import type { Added, Fill } from "./types";

/** Подписи узла: что сделает щелчок и чьё это меню */
export interface NodeWords {
  /** Щелчок и первый пункт меню: «Изменить шаг…» */
  edit: string;
  /** Кнопка «⋮»; нет её — узел только открывает окно */
  more?: string;
}
/**
 * Правка схемы: добавить, открыть, перенести и убрать. Нет её — схема только показывает.
 * at — путь шага «2.no.1» или адрес другого узла: «when:0», «cond:1», «start», «conds», «modes».
 */
export interface SchemeEdit {
  /** У правила — шаги, у сценария — пункты: для подписей */
  of: "rule" | "work";
  /** Номер шага, который встанет в это место: «3Б.2» */
  numberAt: (slot: Slot) => string;
  options: (slot: Slot) => readonly StepOption[];
  add: (slot: Slot, option: string) => void;
  /** Кнопки «+ Событие», «+ Условие» и «+ Действие» */
  adders: Readonly<Record<Added, ReactNode>>;
  /** Список поверх пустого узла: «событие не выбрано» */
  fill: Readonly<Record<Fill, (label: string) => ReactNode>>;
  words: (at: string) => NodeWords;
  menu: (at: string) => MenuEntry[];
  open: (at: string) => void;
  remove: (at: string) => void;
  /** Перенести шаг мышью */
  grab: (path: string, e: PointerEvent<HTMLElement>) => void;
  /** Шаг, который переносят */
  moving: { path: string; step: RuleStep; by: "mouse" | "choice" } | null;
  why: (slot: Slot) => WhyNot | null;
  /** Место, на которое шаг встанет, если отпустить мышь */
  over: string | null;
  place: (slot: Slot) => void;
  /** Место запоминает, где оно на экране */
  spot: (slot: Slot) => RefCallback<HTMLElement>;
  /** Узел, который только что встал на место: берёт фокус и моргает */
  fresh: Fresh | null;
}
/**
 * Правило, каким оно было, когда открыли окно, и запись правки того же показа. Пока окно открыто, правило могут
 * изменить на сервере: номера шагов станут другими. Правка ложится на прежнее, а с новым её соединяет страница.
 */
export interface From {
  content: RuleContent;
  onChange: (content: RuleContent) => void;
}
export interface Fresh {
  at: string;
  take: RefCallback<HTMLElement>;
}
export const SchemeEditContext = createContext<SchemeEdit | null>(null);
export const isStepPath = (at: string) => /^\d/.test(at);
