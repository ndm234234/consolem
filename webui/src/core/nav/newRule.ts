import { createStore } from "zustand/vanilla";
import type { MessageKey } from "../i18n/languages";
import type { Place } from "./link";
import { nav } from "./nav";

/** С чего начать новое правило: запуск, шаблон, событие или действие объекта. */
export interface RuleSeed {
  start: "event" | "schedule";
  /** Событие или действие самого объекта: motion, io.input, output, record, unit, событие детектора */
  from?: string;
  /** Уточнение события детектора: вид, шаблон */
  match?: Record<string, string>;
  /** Шаблон правила */
  template?: string;
  /** Объекты, которые встанут в правило, через запятую */
  unit?: string;
  /** Что консоль подставила, кроме события или действия объекта */
  note?: MessageKey;
  /** Отменили — вернуться сюда */
  back?: Place | undefined;
}
export const newRule = createStore<{ seed: RuleSeed | null }>(() => ({ seed: null }));
/** Открыть «Автоматизацию» с окном «Новое правило». */
export function askNewRule(seed: RuleSeed) {
  newRule.setState({ seed });
  nav.getState().go({ app: "rules" }, { link: true });
}
