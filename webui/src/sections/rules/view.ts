import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { keep } from "../../core/kept";
import { onUser, readPersonal, writePersonal } from "../../core/personal";
import { leaveGuards } from "../../core/draft/leave";
import { drafts, dropEdits } from "../../core/draft/drafts";
import type { Rule, RuleContent, RuleFire, ScheduleWrite } from "../../core/api/gen/contract.schemas";
import { nav, useNav } from "../../core/nav/nav";
import type { RuleSeed } from "../../core/nav/newRule";
import type { LeftRule } from "../../core/ops/ruleCreator";
import type { Change } from "./changes";
import type { History } from "./history";
import type { RuleFilter } from "./model";
import type { Place } from "../../core/nav/link";
import { pagePlace, parsePage, type NewStart, type NewWorkKind, type Page } from "../../core/nav/rulesPage";

export function usePage() {
  const option = useNav((s) => (s.place.app === "rules" ? s.place.option : undefined));
  const tab = useNav((s) => s.place.tab) ?? "cfg";
  const go = useNav((s) => s.go);
  return {
    page: parsePage(option),
    tab,
    open: (p: Page, to?: string) => go(pagePlace(p, to), { link: true }),
    openTab: (p: Page, to: string) => go(pagePlace(p, to)),
  };
}

// ── Список слева ──
type RuleDialog =
  | { type: "new" | "check" | "newTask" | "install" }
  | { type: "mute" | "delete"; ids: readonly string[] }
  | { type: "turnOn"; id: string }
  /** Запустить сценарий: id — правило с его ходом */
  | { type: "launch"; id: string }
  /** Задание или сценарий, у которого нет хода */
  | { type: "deleteUnit"; what: NewWorkKind; uid: string }
  /** Новый скрипт; server — с карточки какого сервера пришли */
  | { type: "newScript"; server?: string | undefined }
  | { type: "deleteScript"; uid: string }
  /** Пакет одной версии */
  | { type: "deletePack"; uid: string }
  | { type: "state"; ids: readonly string[]; mode: "off" | "watch" | "work" };
interface View {
  filter: RuleFilter;
  marked: ReadonlySet<string>;
  dialog: RuleDialog | null;
  /** Отбор запусков правила */
  trace: TraceFilter;
  /** Раскрытые запуски */
  openFires: ReadonlySet<string>;
  /** Правило с неприменённой правкой; новое — целиком: на сервере его ещё нет */
  draft: {
    id: string | null;
    option: string;
    rule?: Rule;
    /** Объект сценария: его правки — часть этой */ unit?: string;
    /** Имя нового задания: правила у него нет */
    task?: string;
  } | null;
  /** Сама правка: ждёт и тогда, когда со страницы правила ушли */
  kept: Kept | null;
  /** Шаги назад и вперёд у этой правки */
  history: History | null;
  /** Новый сценарий или новое задание: на сервере его ещё нет */
  newWork: NewWork | null;
  /** Правило черновика, создание которого оборвалось */
  left: LeftRule | null;
  /** Страница, которую открыли, чтобы сразу создать */
  asked: AskedPage | null;
  /** Что не применено: для вопроса */
  unapplied: { name: string; changes: readonly Change[] };
  /** Какое по счёту новое правило: у каждого своя страница с нуля */
  newRun: number;
  /** Выбранное в окне «Новое правило» */
  newRule: Partial<NewRule>;
  /** Это окно только что закрыли: строка внизу моргает */
  newHidden: boolean;
  /** Группа особых дней, к которой привела ссылка */
  dayGroup: string | null;
  /** Последнее открытое расписание */
  schedule: string | null;
  /** Несохранённое новое расписание */
  newSchedule: ScheduleWrite | null;
  /** Ход правила — схемой или списком: один вид на все правила, пока открыта консоль */
  look: Look;
  /** То же у разбора запуска */
  traceLook: Look;
  /** Пункт списка, к которому привёл узел схемы; новый объект на каждый приход */
  goTo: { row: string } | null;
  /** Расписания «только здесь» нового правила: владельца получат, когда правило создадут */
  ownSchedules: readonly string[];
}
export type Look = "list" | "scheme";
export type AskedPage = "modes" | "days" | "between" | "tasks";
export interface NewWork {
  /** Страница, на которой его заполняют */
  option: string;
  kind: string;
  domainId: string;
  name: string;
  properties: Readonly<Record<string, unknown>>;
  /** Ход сценария; у задания его нет */
  content: RuleContent | null;
  /** Секретные поля, которые заданы у копируемого: значений сервер не отдаёт */
  secrets: readonly string[];
}
export interface Kept {
  /** Страница правила */
  option: string;
  content: RuleContent;
  /** Правило, с которого начали правку */
  base?: Rule;
  /** Номер возвращаемой версии */
  restored?: number;
  /** Имя нового правила складывается само */
  auto?: boolean;
}
export interface NewRule {
  step: "start" | "template";
  start: NewStart;
  template: string;
  q: string;
  /** С чем пришли из карточки объекта */
  seed: RuleSeed | null;
}
export type TraceFilter = "all" | "fail" | "skip" | "watch";
const NEW_RULE = "cfg.wz.newRule";
const savedRule = () => (readPersonal(NEW_RULE) as Partial<NewRule> | null) ?? {};
export const view = createStore<View>(() => ({
  filter: "all",
  marked: new Set(),
  dialog: null,
  trace: "all",
  openFires: new Set(),
  draft: null,
  kept: null,
  history: null,
  newWork: null,
  left: null,
  asked: null,
  unapplied: { name: "", changes: [] },
  newRun: 0,
  newRule: savedRule(),
  newHidden: false,
  dayGroup: null,
  schedule: null,
  newSchedule: null,
  look: "scheme",
  traceLook: "list",
  goTo: null,
  ownSchedules: [],
}));
onUser(() => {
  view.setState(({ dialog }) => ({ newRule: savedRule(), dialog: dialog?.type === "new" ? null : dialog }));
});
view.subscribe(({ newRule }, was) => {
  if (newRule !== was.newRule) writePersonal(NEW_RULE, Object.keys(newRule).length ? newRule : null);
});
leaveGuards.add(() => view.getState().draft !== null);
/** Начато «Новое правило»: обычный запуск выбрала консоль, а не человек. */
leaveGuards.add(() => {
  const { seed, step = "start", start = "event", template, q } = view.getState().newRule;
  return !!seed || step !== "start" || start !== "event" || !!template || !!q;
});
// Правили только объект сценария, а его правку применили или сбросили в другом месте: черновика больше нет
drafts.subscribe(({ drafts: left }) => {
  const { draft, kept } = view.getState();
  if (draft?.unit !== undefined && !kept && !(draft.unit in left)) view.setState({ draft: null });
});
/** keepHistory — правку отменили по шагам: вернуть её ещё можно */
export function dropDraft(keepHistory = false) {
  const unit = view.getState().draft?.unit;
  if (unit !== undefined) dropEdits(unit);
  view.setState({
    draft: null,
    kept: null,
    newWork: null,
    left: null,
    ownSchedules: [],
    ...(!keepHistory && { history: null }),
  });
}
/** Действие бросит черновик правила: сначала спросить. */
export function askDraft(run: () => void) {
  if (!view.getState().draft) {
    run();
    return;
  }
  nav.setState({
    heldDraft: () => {
      nav.setState({ heldDraft: null });
      run();
    },
  });
}
const isRule = (option: string | undefined) => ["rule", "new", "newWork"].includes(parsePage(option).type);
/** Черновик у консоли один: его теряет только переход к другому правилу. */
export function losesDraft(to: Place): boolean {
  const { draft } = view.getState();
  return draft !== null && to.app === "rules" && isRule(to.option) && to.option !== draft.option;
}
/** Страница, на которой раздел оставили; вместо другого правила — правило с черновиком. */
export function lastPlace(): Place {
  const { place, steps, pos } = nav.getState();
  const last = [...steps.slice(0, pos).map((s) => s.place), place].findLast((p) => p.app === "rules");
  const { draft } = view.getState();
  if (draft && isRule(last?.option) && last?.option !== draft.option) return pagePlace(parsePage(draft.option));
  return last ?? { app: "rules" };
}
const FLASH_MS = 2600;
/** Показать карточку группы особых дней. */
export function showGroup(dayGroup: string) {
  view.setState({ dayGroup });
  setTimeout(() => view.setState({ dayGroup: null }), FLASH_MS);
}
/** Открыть пункт правила в списке. */
export function goRow(row: string) {
  const goTo = { row };
  view.setState({ look: "list", goTo });
  setTimeout(() => view.setState((s) => (s.goTo === goTo ? { goTo: null } : {})), FLASH_MS);
}
export const editNewRule = (set: Partial<NewRule>) => view.setState((s) => ({ newRule: { ...s.newRule, ...set } }));
export const useView = <T>(pick: (s: View) => T) => useStore(view, pick);
export const openDialog = (dialog: RuleDialog | null) => view.setState({ dialog });
export function toggleMark(id: string) {
  view.setState((s) => {
    const marked = new Set(s.marked);
    if (!marked.delete(id)) marked.add(id);
    return { marked };
  });
}
export function toggleFire(id: string) {
  view.setState((s) => {
    const openFires = new Set(s.openFires);
    if (!openFires.delete(id)) openFires.add(id);
    return { openFires };
  });
}
/** Запуск кончился — его строка сворачивается: под своим ключом он открыт только до перемены. */
export const fireKey = (f: RuleFire) => `${f.id}|${f.result}`;
/** Новый запуск — сразу раскрытым. */
export const showFire = (f: RuleFire) => {
  keep(`fires:${f.ruleId}.q`, "");
  view.setState((s) => ({ trace: "all", openFires: new Set(s.openFires).add(fireKey(f)) }));
};
export const clearMarks = () => view.setState({ marked: new Set() });
