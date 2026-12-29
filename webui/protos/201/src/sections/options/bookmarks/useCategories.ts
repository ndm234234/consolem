import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDomains } from "../../../core/domain/domain";
import { valueAt } from "../../../core/draft/draft";
import { editUnit } from "../../../core/draft/drafts";
import { uuid } from "../../../core/uuid";
import { useDrafted } from "../useSettings";
import { categoriesOf, categoryPath, problemOf, removedTwin, type Category } from "./model";

/** Категории закладок домена с правками, которые ждут «Применить». */
export function useCategories(domain: Unit) {
  const list = categoriesOf(domain, useDrafted()(domain));
  const write = (id: string, value: unknown) => {
    editUnit(domain, categoryPath(id), value);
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

/** Домены, где у категории негодное название. */
export function useCategoryProblems(): string[] {
  const drafted = useDrafted();
  return (useDomains().data ?? [])
    .filter((d) => {
      const all = categoriesOf(d, drafted(d));
      return all.some((c) => problemOf(c, all));
    })
    .map((d) => d.name);
}
