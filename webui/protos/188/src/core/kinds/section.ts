import type { QueryClient } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import type { useT } from "../i18n/I18n";
import type { Place } from "../nav/link";
import type { System } from "./system";

/** Что общий поиск нашёл в разделе. */
export interface Found {
  /** Что это: «Настройка», «Правило» */
  mark: string;
  title: string;
  sub: string;
  place: Place;
  /** Список раздела слева уже показывает это сам */
  inAside?: boolean;
  /** Ещё что-то сделать при переходе */
  onGo?: () => void;
}

/** Экран раздела рельса. */
export interface SectionScreen {
  /** Список слева, на месте дерева: корень — <aside>. Нет — раздел во всю ширину */
  Aside?: ComponentType;
  /** Содержимое <main> */
  Main: ComponentType;
  /** Куда ведёт кнопка рельса, если не в начало раздела */
  home?: () => Place;
  /** Работает всё время, пока раздел есть на рельсе */
  Background?: ComponentType;
  /** Что общий поиск находит в разделе: страницы, настройки; из прочитанного — роли, правила */
  finds?: (system: System, t: ReturnType<typeof useT>, client: QueryClient) => Found[];
  /** Набранное в общем поиске сужает сам раздел, а не дерево */
  filters?: boolean;
  /** Поле поиска в шапке вместо общего; общее раздел получает и может вернуть */
  Search?: ComponentType<{ common: ReactNode }>;
}
