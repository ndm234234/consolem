import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { denialOf } from "../core/kinds/rights";
import { useDenialText } from "../core/kinds/useDenialText";
import { useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { toast } from "../ui/toasts";
import { flashRows } from "./drag/dragStore";
import { parentOf, setParent } from "../core/units/folderParents";
import { setOpen } from "./treeState";
import { useAllFolders } from "./useAllFolders";
import { useTreeView } from "./useTree";

export const UNDO_SECS = 8;

/** Папку — в другую папку или в корень домена: перенос ждёт в плане. Ответ — переехала ли она. */
export function useMoveFolder() {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const { view } = useTreeView();
  const { all } = useAllFolders();
  const denialText = useDenialText();
  return (folder: Unit, target: string): boolean => {
    const { uid, name } = folder;
    const domainId = folder.domainId ?? "";
    const was = parentOf(folder);
    // Корень домена — null, а не uid домена: родитель папки — папка или никто
    const to = target === domainId ? null : target;
    if (was === to || uid === target) return false;
    const denial = denialOf(folder, "move");
    if (denial) {
      toast(denialText(denial));
      return false;
    }
    setParent(folder, to);
    // Папку видно на новом месте
    const at = all?.find((f) => f.uid === target);
    setOpen(view, [domainId, ...(at?.path ?? [])], true);
    go(nodePlace(place, uid), { link: true });
    const undo = () => {
      setParent(folder, was);
      flashRows([[was ?? domainId, uid]], uid);
    };
    const where = at?.name.split(" / ").at(-1);
    toast(
      to === folder.parentId
        ? t("folder.done.back", { name })
        : where === undefined
          ? t("folder.done.root", { name })
          : t("folder.done.place", { to: where, name }),
      { label: t("common.undo"), run: undo, secs: UNDO_SECS },
    );
    return true;
  };
}
