import { useQueryClient } from "@tanstack/react-query";
import type { ProblemError, Unit } from "../core/api/gen/contract.schemas";
import { keyOf } from "../core/draft/blocks";
import { pointerPath } from "../core/draft/draft";
import { covers, drafts } from "../core/draft/drafts";
import { useSystem } from "../core/kinds/SystemProvider";
import type { Place } from "../core/nav/link";
import { nav } from "../core/nav/nav";
import { pagePlace } from "../core/nav/rulesPage";
import { nodePlace } from "../core/nav/usualTab";
import { tabOfField } from "../form/useUnitSchema";
import { isOnPage } from "../subsystem/openPage";
import { blockOnScreen, reachField, untilTouched } from "../ui/reachField";
import { planCardFor } from "./cardFor";
import { CARDS } from "./cards";
import { isShown, isTabUseless } from "./openTabs";

/** Сколько ждать поле: карточка уже на экране или ещё открывается и дочитывает свою часть кода. */
const HERE_MS = 500;
const THERE_MS = 4_000;

/** Перейти по ссылке. false — консоль сначала спросит о несохранённой правке, и на месте мы не оказались. */
function goTo(place: Place) {
  nav.getState().go(place, { link: true });
  return nav.getState().place === place;
}

/**
 * Привести к полю, которое сервер не принял: туда, где его правили, — блок правки помнит карточку и вкладку. Там поля
 * нет или правили не в карточке (дерево, таблица) — в «Все параметры» объекта.
 */
export function useGoToRefused() {
  const client = useQueryClient();
  const system = useSystem();
  const reach = async (unit: Unit, error: ProblemError, signal: AbortSignal) => {
    const { uid } = unit;
    const path = pointerPath(error.field ?? "");
    const edits = drafts.getState().drafts[uid]?.edits ?? [];
    // Отказ бывает и у соседнего поля: включили нейрофильтр, а файла нет
    const own =
      edits.find((e) => covers(error, e.path)) ??
      edits.find((e) => e.path.length > 1 && e.path[0] === path[0] && e.path[1] === path[1]);
    // Само поле не правили (выбрали диск, а том на него не помещается) — ищем его там, где правили остальное
    const only = !own;
    const at = (own ?? edits.find((e) => e.block))?.block;
    const block = at ? keyOf(at) : null;
    const { place } = nav.getState();
    const page = planCardFor(system, unit, CARDS)?.rulesPage;
    const home = page ? pagePlace({ type: page, id: uid }) : nodePlace(place, at?.owner ?? uid);
    const open = place.app === home.app && place.node === home.node && place.option === home.option;
    const here = block === null ? open : blockOnScreen(block);
    // Правили в «Все параметры», а открыта настройка: блока на её вкладках нет
    if (here || !at || !isTabUseless(at.owner, at.tab)) {
      const form = open && place.app === "hw" ? place.form : undefined;
      if (!here && !goTo({ ...home, ...(at && !page && { tab: at.tab }), ...(form && { form }) })) return;
      const wait = here ? HERE_MS : THERE_MS;
      if (await reachField({ uid, path, block, only, shown: () => isShown(uid), signal, wait })) return;
    }
    // Своя страница подсистемы отметила поле сама
    if (page || isOnPage(error.field ?? "")) return;
    const inForm = path[0] === "properties" || path[0] === "name";
    const tab =
      path[0] === "properties" ? await tabOfField(client, system, unit, path[1] ?? "").catch(() => null) : "gen";
    if (signal.aborted || tab === null) return;
    // Папок и места объекта в «Все параметры» нет: открываем карточку
    if (goTo({ ...nodePlace(place, uid), tab, ...(inForm && { form: "all" as const }) }) && inForm)
      await reachField({ uid, path, block: null, signal, wait: THERE_MS });
  };
  return (unit: Unit, error: ProblemError) => untilTouched((signal) => reach(unit, error, signal));
}
