import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { amend, forget, jump, settle, visit, type Step, type Trail } from "./history";
import { parseLink, type Place } from "./link";

interface NavState extends Trail {
  place: Place;
  /** Домен, выбранный в рельсе: сужает все разделы. null — все домены */
  domain: string | null;
  /** Где человек был в каждом разделе: туда возвращает рельс */
  last: Readonly<Record<string, Place>>;
  /** Номер перехода по ссылке: сменился — место, куда пришли, моргает */
  flash: number;
  /** Место последнего перехода по ссылке */
  linked: Place | null;
  /** Правка не сохранена: уйти в это место — сначала спросить */
  guard: ((to: Place) => boolean) | null;
  /** Переход, который ждёт ответа человека */
  held: (() => void) | null;
  /** Черновик, который ждёт и вне своей страницы: этот переход его потеряет — сначала спросить */
  draftGuard: ((to: Place) => boolean) | null;
  /** Переход, который ждёт ответа о черновике */
  heldDraft: (() => void) | null;
  /** Разделов с деревом несколько: в каком из них это место. null — раздел один, место его не называет */
  treeOf: ((place: Place) => string | undefined) | null;
  setTreeOf: (treeOf: NavState["treeOf"]) => void;
  /** Уточнить открытое место: шага истории нет, вопросов человеку — тоже */
  settle: (place: Place) => void;
  /** domain — заодно сменить выбор домена: тем же шагом истории */
  go: (place: Place, how?: { link?: boolean; domain?: string | null | undefined }) => void;
  chooseDomain: (id: string | null) => void;
  /** Домена больше нет: в выборе и в шагах истории вместо него — все домены */
  forgetDomain: (id: string) => void;
  /** Дописать шаг истории */
  amend: (pos: number, more: Pick<Step, "scroll" | "title">) => void;
  /** Шаг по истории: −1 — назад */
  step: (by: number) => void;
}

type Nav = StoreApi<NavState>;

/** История переходов. Ходит через history браузера: его кнопки и Alt+←/→ делают то же. Адрес страницы не меняется. */
function createNav(
  // Navigation API есть не во всех браузерах, которые мы поддерживаем
  win: Pick<Window, "history" | "location" | "addEventListener"> & { navigation?: Window["navigation"] },
): Nav {
  const start = parseLink(win.location.hash) ?? { app: "hw" };
  const push = (before: Trail, after: Trail) => {
    if (after.steps.length !== before.steps.length || after.pos !== before.pos)
      win.history.pushState({ nav: after.pos }, "");
  };
  const store = createStore<NavState>((set, get) => ({
    ...visit({ steps: [], pos: -1 }, start),
    place: start,
    domain: null,
    last: {},
    flash: 0,
    linked: null,
    guard: null,
    held: null,
    draftGuard: null,
    heldDraft: null,
    treeOf: null,
    setTreeOf(treeOf) {
      set({ treeOf });
      const { place } = get();
      const now = named(place);
      if (now.tree !== place.tree) get().settle(now);
    },
    settle(place) {
      const now = named(place);
      const { last } = get();
      set({ ...settle(get(), now), place: now });
      // Человек никуда не уходил: рельсу запоминать нечего
      set({ last });
    },
    go(to, how) {
      const before = get();
      const place = named(to);
      if (hold(place, () => get().go(place, how))) return;
      const domain = how?.domain === undefined ? before.domain : how.domain;
      const trail = visit(before, place, how?.link, domain);
      set({ ...trail, place, domain, ...(how?.link && { flash: before.flash + 1, linked: place }) });
      push(before, trail);
    },
    chooseDomain(domain) {
      const before = get();
      const trail = visit(before, before.place, false, domain);
      set({ ...trail, domain });
      push(before, trail);
    },
    forgetDomain(id) {
      const before = get();
      set({ ...forget(before, id), domain: before.domain === id ? null : before.domain });
    },
    amend(pos, more) {
      set(amend(get(), pos, more));
    },
    step(by) {
      const to = get().pos + by;
      if (by && get().steps[to]) win.history.go(by);
    },
  }));
  /** Место в дереве вместе с разделом: не назван — открытый, а из раздела без дерева — первый на рельсе. */
  const named = (place: Place): Place => {
    const { treeOf, place: open } = store.getState();
    if (!treeOf || place.app !== "hw") return place;
    const tree = treeOf({ ...(open.app === "hw" && open.tree !== undefined && { tree: open.tree }), ...place });
    return tree === undefined || tree === place.tree ? place : { ...place, tree };
  };
  store.subscribe(({ place }, before) => {
    if (place === before.place) return;
    // То же место, а не копия: карточка выборки открыта поверх него
    let left = before.place;
    if (left.event !== undefined) {
      // Окно события журнала само снова не открывается
      left = { ...left };
      delete left.event;
    }
    store.setState({ last: { ...before.last, [left.tree ?? left.app]: left } });
  });
  // Уйти нельзя без ответа: переход ждёт его
  const hold = (to: Place, run: () => void): boolean => {
    const { guard, draftGuard } = store.getState();
    if (guard?.(to))
      store.setState({
        held: () => {
          store.setState({ guard: null, held: null });
          run();
        },
      });
    else if (draftGuard?.(to))
      store.setState({
        heldDraft: () => {
          store.setState({ heldDraft: null });
          run();
        },
      });
    else return false;
    return true;
  };
  win.history.replaceState({ nav: 0 }, "");
  /** Номер шага, на котором стоит браузер. Нет номера — ссылку вставили в адрес открытой консоли */
  const at = (): number => {
    const state: unknown = win.history.state;
    return typeof state === "object" && state && "nav" in state ? Number(state.nav) : NaN;
  };
  const openPasted = (): boolean => {
    const link = Number.isNaN(at()) ? parseLink(win.location.hash) : null;
    if (!link) return false;
    win.history.replaceState({ nav: store.getState().pos }, "");
    store.getState().go(link, { link: true });
    return true;
  };
  // Та же ссылка ещё раз: Firefox не шлёт popstate, о переходе говорит только Navigation API
  win.navigation?.addEventListener("currententrychange", openPasted);
  win.addEventListener("popstate", () => {
    if (openPasted()) return;
    const pos = at();
    const trail = jump(store.getState(), pos);
    const step = trail.steps[trail.pos];
    const was = store.getState().pos;
    if (step && pos !== was && hold(step.place, () => win.history.go(pos - was))) {
      // Браузер уже перешёл: вернуть его и спросить
      win.history.go(was - pos);
      return;
    }
    if (step) store.setState({ ...trail, place: step.place, domain: step.domain });
  });
  return store;
}

export const nav = createNav(window);
export function useNav<T>(pick: (state: NavState) => T): T {
  return useStore(nav, pick);
}
