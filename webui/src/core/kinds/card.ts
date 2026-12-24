import type { ComponentType } from "react";
import type { ProblemError, Text, Unit, UnitKind } from "../api/gen/contract.schemas";
import type { QueryClient } from "@tanstack/react-query";
import type { Draft, Path, PlanRow } from "../draft/draft";
import type { DraftStep } from "../draft/drafts";
import type { useT } from "../i18n/I18n";
import type { useText } from "../i18n/useText";
import type { MessageKey } from "../i18n/languages";
import type { System } from "./system";

/** Пункт меню объекта: «Ещё» в шапке и правый щелчок в дереве. */
export interface CardMenuItem {
  id: string;
  label: MessageKey;
  icon?: "rotate-ccw" | "download" | "copy";
  /** Почему пункт недоступен; read — прочитанный объект */
  why?: (unit: Unit, read: (uid: string) => Unit | undefined) => MessageKey | null;
  /** Объект уже открыт */
  run: (uid: string) => void;
}

/** Строка плана своими словами. */
export interface PlanLine {
  label: string;
  from: string;
  to: string;
  /** Подпись уже называет объект («Поддетектор «Вход»»): в плане того, кто выше, — без ««имя»: …» */
  whole?: true;
}

/** Значение свойства в плане. was — чем оно было, в столбце «Станет». */
export interface PlanValueProps {
  unit: Unit;
  value: unknown;
  was?: { value: unknown };
}

/** Карточка профиля: своя вёрстка вместо формы по схеме. */
export interface ProfileCard {
  /** Профиль vms.camera/1 или код вида kind:ipsrv */
  for: string;
  /** Вкладки объекта; пусто — объект показывает форма по схеме */
  tabs: (unit: Unit, system: System, children: readonly Unit[]) => { id: string; label: MessageKey }[];
  /** Вкладки зависят от объектов под объектом */
  tabsByChildren?: true;
  /** Единственную вкладку тоже показать */
  oneTab?: true;
  Card: ComponentType<{ unit: Unit; tab: string }>;
  /** «Все параметры», если не обычная форма по схеме */
  AllCard?: ComponentType<{ unit: Unit; tab: string; onBack: () => void }>;
  /** Кнопки в шапке объекта */
  HeadActions?: ComponentType<{ unit: Unit }>;
  /** Свои пункты меню объекта */
  menu?: (kind: UnitKind, system: System) => readonly CardMenuItem[];
  /** Значения свойств в плане, которые по схеме не прочитать */
  planValues?: Readonly<Record<string, ComponentType<PlanValueProps>>>;
  /** Своя страница объекта в «Автоматизации»: оттуда ссылка подвала ведёт на неё, а не в «Оборудование» */
  rulesPage?: "scenario" | "task" | "script";
  /** Названия свойств в плане: главнее подписи схемы */
  planNames?: Readonly<Record<string, MessageKey>>;
  /** Без группы перед названием свойства в плане: «Включено», а не «Основные: Включено» */
  planGroups?: false;
  /** Уведомление после «Сбросить» внизу карточки, если не обычное */
  planDropped?: MessageKey;
  /** Все «да» и «нет» в плане — «вкл» и «выкл» */
  planOnOff?: true;
  /** Карточка — форма по схеме с дополнениями: в плане «да» и «нет», как у формы */
  planYesNo?: true;
  /** Значение свойства, которого нет в объекте (по описанию профиля): его показывают «Было» и поле */
  planAbsent?: Readonly<Record<string, unknown>>;
  /** Отказ проверки словами карточки: поле и причина. null — общими словами */
  planError?: (
    unit: Unit,
    error: ProblemError,
    words: { t: ReturnType<typeof useT>; text: ReturnType<typeof useText>; system: System },
  ) => { field: string; why: string } | null;
  /** То же, когда хватает текста */
  planWords?: Readonly<Record<string, (value: unknown, t: ReturnType<typeof useT>) => string>>;
  /** Свойство → его строки плана: несколько, одна или ни одной. Свойства нет в ответе — обычная строка.
   * parent — объект над этим из кэша, если он прочитан: подписи настроек правила детектора знает камера.
   * Ключ — свойство целиком или его путь через «/» («properties/readerOut»): строки одного свойства разделены */
  planLines?: (
    unit: Unit,
    rows: readonly PlanRow[],
    t: ReturnType<typeof useT>,
    parent?: Unit,
    /** Объект из кэша по коду: шаблон подобъекта СКУД лежит у корня, названия ссылок — у соседей */
    cached?: (uid: string) => Unit | undefined,
    words?: { text: ReturnType<typeof useText>; system: System },
  ) => ReadonlyMap<string, readonly PlanLine[]>;
  /** Почему правки в план не пускать */
  planBlock?: (draft: Draft, system: System, client: QueryClient) => Promise<MessageKey | null>;
  /** Шаги, которых требуют правки объекта, и что сказать о них под планом */
  planSteps?: (
    draft: Draft,
    system: System,
    client: QueryClient,
    t: ReturnType<typeof useT>,
  ) => Promise<{ steps: DraftStep[]; note?: MessageKey }>;
  /** Пометка строки объекта под этим в его плане */
  planInner?: (unit: Unit, path: Path) => MessageKey | null;
  /** Как консоль применит план объекта, если не обычными словами */
  planFoot?: MessageKey;
  /** Под таблицей плана: чем грозят правки объекта */
  PlanNote?: ComponentType<{ unit: Unit; rows: readonly PlanRow[] }>;
  /** Почему поле у объекта сейчас не действует; null — действует. Правка нескольких его не предлагает
   * (скорость порта при протоколе TCP). unit — со значениями черновика */
  fieldOff?: (unit: Unit, name: string) => MessageKey | null;
  /** Слова плана о месте правки и его значениях, если схема их не даёт */
  planText?: (
    path: Path,
    kind: UnitKind | undefined,
    t: ReturnType<typeof useT>,
    text: ReturnType<typeof useText>,
  ) => { label?: Text; values?: Record<string, Text> };
}
