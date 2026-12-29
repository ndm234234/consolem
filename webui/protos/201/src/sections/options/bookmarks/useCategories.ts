import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDomains } from "../../../core/domain/domain";
import { pointerPath, valueAt } from "../../../core/draft/draft";
import { drafts, editUnit, setErrors } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { uuid } from "../../../core/uuid";
import { PAGE_SIZES } from "../../../ui/pages";
import { withDraft } from "../optionsDraft";
import { useDrafted } from "../useSettings";
import { categoriesOf, categoryPath, isCategory, problemOf, removedTwin, type Category } from "./model";

/** Категории закладок домена с правками, которые ждут «Применить». */
export function useCategories(domain: Unit) {
  const list = categoriesOf(domain, useDrafted()(domain));
  const write = (id: string, value: unknown) => {
    editUnit(domain, categoryPath(id), value);
    // Название занято или свободно — зависит от всех категорий: правка одной снимает отказ и у других
    const errors = drafts.getState().errors[domain.uid] ?? [];
    setErrors(
      domain.uid,
      errors.filter((e) => !isCategory(pointerPath(e.field ?? ""))),
    );
  };
  const restore = ({ id }: Category) => {
    write(id, valueAt(domain, categoryPath(id)));
  };
  return {
    list,
    add: (name: string) => {
      const gone = removedTwin(name, list);
      if (gone) restore(gone);
      else write(uuid(), { name: name.trim() });
    },
    rename: ({ id }: Category, name: string) => {
      write(id, { name: name.trim() });
    },
    remove: ({ id }: Category) => {
      write(id, null);
    },
    restore,
  };
}

/** Категории с негодным названием: «Домен 1 — Кража». */
export function useCategoryProblems(): string[] {
  const t = useT();
  const drafted = useDrafted();
  const domains = useDomains().data ?? [];
  return domains.flatMap((d) => {
    const all = categoriesOf(d, drafted(d));
    return all
      .filter((c) => problemOf(c, all))
      .map((c) => c.saved ?? (c.name || t("marks.newOne")))
      .map((name) => (domains.length > 1 ? t("maps.plan.at", { domain: d.name, name }) : name));
  });
}

/** Что искать, чтобы увидеть категорию: на первой странице короткого списка она видна и так. */
export function findCategory(uid: string, id: string): string {
  const draft = drafts.getState().drafts[uid];
  if (!draft) return "";
  const all = categoriesOf(draft.base, withDraft(draft.base, draft));
  const c = all.length > PAGE_SIZES[0] ? all.find((x) => x.id === id) : undefined;
  return c?.saved ?? c?.name ?? "";
}
