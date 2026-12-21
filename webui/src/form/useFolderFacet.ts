import type { Unit } from "../core/api/gen/contract.schemas";
import { useDomainChoice, useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { groupPlace } from "../core/units/group";
import { noFolderId, useFolders } from "../core/units/useFolders";
import type { Facet } from "./Facets";

interface Options<T> {
  /** Объект, который лежит в папках: камера. undefined — в папках такого не бывает */
  unit: (item: T) => Unit | undefined;
  /** false — признак сейчас не нужен: папки не читать */
  on?: boolean;
  /** Папку открыли на другом срезе: строка о фильтре это говорит */
  opened?: boolean | undefined;
  /** «31 детектор»; нет — пункты без чисел */
  count?: (n: number) => string;
}
/** Признак «папка»: папка собирает и то, что лежит в её подпапках. null — папок в системе нет. */
export function useFolderFacet<T>({ unit, on = true, opened = false, count }: Options<T>): Facet<T> | null {
  const t = useT();
  const folders = useFolders(on);
  const chosen = useDomainChoice();
  const all = useDomains().data ?? [];
  const domains = chosen === null ? all : all.filter((d) => d.uid === chosen);
  if (!folders.size) return null;
  // Доменов несколько: одноимённые папки различает домен
  const domainOf = (uid: string | null | undefined) =>
    domains.length > 1 ? (domains.find((d) => d.uid === uid)?.name ?? "") : "";
  const sub = (n: number, ...path: string[]) =>
    [path.filter(Boolean).join(" / "), count?.(n)].filter(Boolean).join(" · ");
  return {
    id: "folder",
    label: t("det.wz.dim.folder"),
    of: (item) => {
      const at = unit(item);
      if (!at) return [];
      const own = at.folders ?? [];
      return own.length
        ? [...new Set(own.flatMap((uid) => folders.chain(uid).map((f) => f.uid)))]
        : [noFolderId(at.domainId ?? "")];
    },
    text: (id) => (groupPlace(id) ? t("tree.group.nofolder") : folders.path(id)),
    sum: (id) =>
      groupPlace(id)
        ? t("place.det.sum.none")
        : t("place.det.sum.folder", {
            opened: String(opened),
            name: folders.get(id)?.name ?? "",
            nested: String(folders.nested(id).length > 1),
          }),
    field: {
      any: t("place.det.anyFolder"),
      options: (n, value) =>
        domains.flatMap(({ uid: domain }) => {
          const none = noFolderId(domain);
          // Доменов несколько: пустые «Без папки» закрыли бы папки
          const shown = domains.length === 1 || n(none) > 0 || value === none;
          return [
            ...(shown ? [{ value: none, label: t("tree.group.nofolder"), sub: sub(n(none), domainOf(domain)) }] : []),
            ...folders
              .list()
              .filter((f) => f.domainId === domain)
              .map(({ uid, name }) => ({
                value: uid,
                label: name,
                sub: sub(n(uid), domainOf(domain), folders.above(uid)),
              })),
          ];
        }),
    },
  };
}
