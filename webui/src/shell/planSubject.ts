import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { draftRows } from "../core/draft/draft";
import { cardUids, openDrafts, pageSteps, useDrafts } from "../core/draft/drafts";
import { isOf } from "../core/kinds/abilities";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitQuery } from "../core/units/queries";

/** Столько имён называет уведомление, дальше — сколько объектов */
const NAMES = 3;

/** Объекты словами: «Склад», «Офис» или «5 объектов». */
export function useNamed() {
  const t = useT();
  return (units: readonly Unit[]) =>
    units.length > NAMES
      ? t("plan.objects", { n: units.length })
      : units.map(({ name }) => t("plan.named", { name })).join(", ");
}

/**
 * Кого меняет план открытой папки, если не её саму: папки и устройства переносят в дереве, что бы ни было открыто.
 * Пусто — план называет открытую страницу.
 */
export function usePlanSubject(uid: string | undefined): readonly Unit[] {
  const system = useSystem();
  const state = useDrafts((s) => s);
  const page = useQuery({ ...unitQuery(uid ?? ""), enabled: uid !== undefined }).data;
  if (uid === undefined || !page || !isOf(system, page.kind, "core.folder/1") || pageSteps(state.steps, uid).length)
    return [];
  const all = openDrafts(state);
  const changed = cardUids(all, uid).flatMap((id) => {
    const draft = all[id];
    return draft && draftRows(draft, state.accepted[id]).length ? [draft.base] : [];
  });
  return changed.some((u) => u.uid === uid) ? [] : changed;
}
