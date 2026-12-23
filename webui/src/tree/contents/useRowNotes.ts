import { useQuery } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsByIds } from "../../core/units/lists";
import { useAllFolders } from "../useAllFolders";
import type { Item } from "./items";

/** Где ещё лежат устройства строк. root — папка, со вложенными которой показан список; "" — весь домен, null — без вложенных. */
export function useRowNotes(rows: readonly Item[], root: string | null) {
  const t = useT();
  const { limits } = useSystem();
  const ids = rows.filter((i) => !i.folder).map((i) => i.node.id);
  const { data: units } = useQuery({
    queryKey: ["units", "rowFolders", ids],
    enabled: ids.length > 0,
    staleTime: 0,
    queryFn: () => unitsByIds(ids, limits.idsMax),
  });
  const folders = useAllFolders().all;
  const paths = new Map(folders?.map((f) => [f.uid, f.name]));
  const homes = new Map(units?.map((u) => [u.uid, u.folders ?? []]));
  const top = root ? (paths.get(root) ?? "") : "";
  return ({ node, at, folder }: Item) => {
    // Папку удалили — объект об этом события не присылает
    const all = folders && homes.get(node.id)?.filter((f) => paths.has(f));
    if (folder || !all) return "";
    if (root === null) {
      const also = all.filter((f) => f !== at).map((f) => paths.get(f) ?? "");
      return also.length ? t("contents.alsoIn", { folders: also.join(", ") }) : "";
    }
    const below = all.filter((f) => root === "" || f === root || paths.get(f)?.startsWith(`${top} / `));
    if (below.length === 1 && below[0] === root) return "";
    if (!below.length) return t("contents.noFolder");
    const short = (f: string) => {
      const path = paths.get(f) ?? "";
      return f === root ? (path.split(" / ").at(-1) ?? "") : path.slice(top ? top.length + 3 : 0);
    };
    return t("contents.inFolders", { n: below.length, folders: below.map(short).join(", ") });
  };
}
