import type { PlanRow } from "../../../core/draft/draft";
import type { useT } from "../../../core/i18n/I18n";
import type { PlanLine } from "../../../core/kinds/card";
import { pageLabel } from "../pages";
import { nameIn } from "./model";

/** Правка категории закладок в плане: добавить, переименовать, удалить. */
export function categoryLine({ from, to }: PlanRow, t: ReturnType<typeof useT>): PlanLine {
  const page = t(pageLabel("marks"));
  const [was, will] = [nameIn(from), nameIn(to)];
  if (will === undefined)
    return {
      label: t("marks.plan.category", { page, name: was ?? "" }),
      from: t("marks.plan.there"),
      to: t("marks.plan.removed"),
    };
  if (was === undefined)
    return {
      label: t("marks.plan.category", { page, name: will }),
      from: t("marks.plan.none"),
      to: t("marks.plan.added"),
    };
  return { label: t("marks.plan.rename", { page }), from: was, to: will };
}
