import type { QueryClient } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import type { Path } from "../draft/draft";
import type { DraftStep } from "../draft/drafts";
import type { useT } from "../i18n/I18n";
import type { MessageKey } from "../i18n/languages";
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

/** Правки раздела ждут в общем черновике, как правки карточки: подвал раздела показывает их и открывает их план. */
export interface SectionPlan {
  /** Чьи это правки: объекты и владельцы шагов. Пусто — подвала нет */
  useOwners: () => readonly string[];
  /** Ошибка набранного, которое в черновик не пошло: с ней план не открыть */
  useProblem: () => string | null;
  /** Название раздела в очереди и отчёте */
  name: MessageKey;
  /** Заголовок окна плана: {n} — сколько изменений */
  title: MessageKey;
  /** Что говорит окно под таблицей */
  note: MessageKey;
  /** Что ещё сказать под таблицей, если есть что */
  Note?: ComponentType;
  /** Чего правки раздела не достанут — и в плане раздела, и в общем плане вкладки */
  Untouched?: ComponentType;
  /** Уведомление после «Сбросить» */
  dropped: MessageKey;
  /** Убрать набранное, которого в черновике нет */
  forget: () => void;
  /** Чьи шаги, у которых нет объекта: заголовок в плане */
  shared: MessageKey;
  /** Где правят это поле объекта uid */
  placeOf: (path: Path, uid: string) => Place | null;
  /** Где правят то, что меняет шаг без объекта. null — шаг не этого раздела */
  placeOfStep: (step: DraftStep) => Place | null;
  /** Перед планом: «Было» у шагов без объекта — то, что на сервере сейчас */
  refresh: (client: QueryClient) => Promise<void>;
}

/** Экран раздела рельса. */
export interface SectionScreen {
  /** Список слева, на месте дерева: корень — <aside>. Нет — раздел во всю ширину */
  Aside?: ComponentType;
  /** Содержимое <main> */
  Main: ComponentType;
  /** Куда ведёт кнопка рельса, если не в начало раздела */
  home?: () => Place;
  /** Раздел правит через план */
  plan?: SectionPlan;
  /** Работает всё время, пока раздел есть на рельсе */
  Background?: ComponentType;
  /** Что общий поиск находит в разделе: страницы, настройки; из прочитанного — роли, правила */
  finds?: (system: System, t: ReturnType<typeof useT>, client: QueryClient) => Found[];
  /** Набранное в общем поиске сужает сам раздел, а не дерево */
  filters?: boolean;
  /** Поле поиска в шапке вместо общего; общее раздел получает и может вернуть */
  Search?: ComponentType<{ common: ReactNode }>;
}
