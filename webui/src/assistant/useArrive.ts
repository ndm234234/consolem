import { useQueryClient } from "@tanstack/react-query";
import { listUnits } from "../core/api/gen/contract";
import type { AssistFoundFilter, ListUnitsParams } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import { nav } from "../core/nav/nav";
import { startDraft } from "../form/export/draft";
import { FIRST_TITLES, fromRequest } from "../form/export/order";
import { REFERENCE } from "../form/export/useOrder";
import { setPicked } from "../tree/filter";
import { selection, showSelection } from "../tree/selection";
import { toast } from "../ui/toasts";
import type { Found, Plan } from "./chat";
import { draftPlan, sharedValues } from "./planEdits";
import { planToSelection } from "./planSelection";
import { assist, closeDock, dockPlace, editChat } from "./store";

/** Фильтр отбора → параметры GET /units. */
export function unitsQuery({ kinds, fields, implements: profiles, status, noDetector, ...rest }: AssistFoundFilter) {
  const query: ListUnitsParams = {
    ...rest,
    ...(kinds?.length && { kind: kinds.join(",") }),
    ...(fields?.length && { fields: fields.join(",") }),
    ...(profiles?.length && { implements: profiles.join(",") }),
    ...(status?.length && { status: status.join(",") }),
    ...(noDetector && { noDetector: String(noDetector) }),
  };
  return query;
}
export const totalOf = ({ total, ids }: Found) => total ?? ids?.length ?? 0;

// Срезы, где место есть любому объекту
const WIDE = new Set([undefined, "all"]);

/** Показать в консоли то, что предложил ассистент. */
export function useArrive() {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  const { limits, slices } = useSystem();
  // «Оборудования» по папкам и серверам в системе может не быть: тогда — первый срез раздела
  const wide = slices.includes("all") ? { slice: "all" } : {};

  const uncover = (text: string) => {
    if (dockPlace(assist.getState()) === "side" || !assist.getState().open) return;
    closeDock();
    // План ждёт решения, а панели не видно
    const { current } = assist.getState();
    if (current !== null) editChat(current, { unread: true });
    toast(text);
  };

  const showFound = (found: Found) => {
    const { id, ids, filter, conditions } = found;
    setPicked({
      ...{ id, conditions, total: totalOf(found) },
      ...(ids && { ids: ids.slice(0, limits.selectMax) }),
      ...(filter && { filter: unitsQuery(filter) }),
    });
    const { place, go } = nav.getState();
    if (place.app !== "hw" || (slices.includes("all") && !WIDE.has(place.slice)))
      go({ app: "hw", ...wide, ...(place.node && { node: place.node }) }, { link: true });
  };

  /** Всё отобранное — в отметки дерева. */
  const selectFound = async (found: Found) => {
    showFound(found);
    try {
      const uids = [...(found.ids ?? [])];
      let cursor: string | undefined;
      while (found.filter && uids.length < limits.selectMax) {
        const page = await listUnits({
          ...unitsQuery(found.filter),
          limit: limits.pageMax,
          ...(cursor !== undefined && { cursor }),
        });
        uids.push(...page.items.map((u) => u.uid));
        cursor = page.nextCursor;
        if (cursor === undefined) break;
      }
      const ids = new Set(uids.slice(0, limits.selectMax));
      selection.setState({ ids });
      showSelection();
      toast(t("asst.selected", { n: ids.size }));
    } catch (e) {
      toast(problemText(e));
    }
  };

  /** План настройки — в черновик; дерево показывает его объекты. */
  const openPlan = async ({ id, items = [] }: Plan) => {
    const shared = sharedValues(items);
    try {
      const denied = shared ? [] : await draftPlan(client, items);
      if (denied.length) toast(t("rights.plan.skipped", { n: denied.length }));
      // Менять нечего: вести в карточки незачем
      if (denied.length === items.length && items.length) return;
    } catch (e) {
      toast(problemText(e));
      return;
    }
    const ids = items.map((i) => i.uid);
    setPicked({ id, ids, total: ids.length, conditions: [] });
    nav.getState().go({ app: "hw", ...wide, ...(ids[0] !== undefined && { node: ids[0] }) }, { link: true });
    if (shared) planToSelection(items, shared);
    uncover(t(shared ? "asst.plan.inGroup" : "asst.plan.inCards"));
  };

  /** Заказ выгрузки — в раздел «Экспорт». Пароль и супервизора вводит человек. */
  const openOrder = async ({ order }: Plan) => {
    if (!order) return;
    try {
      const reference = await client.query({ ...REFERENCE, staleTime: Infinity });
      const draft = fromRequest({ ...order, idempotencyKey: "" }, t("exp.byAssistant"), reference, Date.now());
      // Это новый заказ: о титрах ассистент не сказал — как в пустом заказе
      startDraft(order.titles ? draft : { ...draft, titles: FIRST_TITLES });
    } catch (e) {
      toast(problemText(e));
      return;
    }
    nav.getState().go({ app: "exp" }, { link: true });
    uncover(t("asst.order.inSection"));
  };

  return { showFound, selectFound, openPlan, openOrder };
}
