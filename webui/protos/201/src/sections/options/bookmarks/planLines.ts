import { pointerPath, valueAt, type PlanRow } from "../../../core/draft/draft";
import type { useT } from "../../../core/i18n/I18n";
import type { PlanLine, ProfileCard } from "../../../core/kinds/card";
import { pageLabel } from "../pages";
import { categoryPath, isCategory, nameIn, refusalKey } from "./model";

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
  return { label: t("marks.plan.rename", { page, name: was }), from: was, to: will };
}

/** Слова о категориях там, где строку плана собирает не раздел: общий план с чужой правкой и отказ сервера. */
export const categoryWords = {
  planText: (path, _, t) =>
    isCategory(path) ? { label: { text: t("marks.plan.one", { page: t(pageLabel("marks")) }) } } : {},
  planWords: {
    bookmarks: (v, t) => (typeof v === "number" ? t("cam.hour", { n: v }) : (nameIn(v) ?? t("marks.plan.none"))),
  },
  planError: (unit, error, { t }) => {
    const path = pointerPath(error.field ?? "");
    const why = refusalKey(error);
    if (!isCategory(path) || !why) return null;
    const page = t(pageLabel("marks"));
    const typed = error.params?.["name"];
    const name = typeof typed === "string" ? typed : nameIn(valueAt(unit, categoryPath(path[3] ?? "")));
    return { field: name ? t("marks.plan.category", { page, name }) : t("marks.plan.one", { page }), why: t(why) };
  },
} satisfies Pick<ProfileCard, "planText" | "planWords" | "planError">;
