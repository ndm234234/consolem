import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { inFolders, isFoldered, isMovableFolder } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitsByIds } from "../core/units/lists";
import { toast } from "../ui/toasts";
import { placeRefusal } from "./drag/place";
import { useFolderMove } from "./FolderDialog";
import { useAllFolders } from "./useAllFolders";

/** Вырезанное в дереве: ждёт «Вставить». */
const cut = createStore<{ units: readonly Unit[]; ids: readonly string[] }>(() => ({ units: [], ids: [] }));
const put = (units: readonly Unit[]) => cut.setState({ units, ids: units.map((u) => u.uid) });
export const useCut = () => useStore(cut, (s) => s.ids);

interface Target {
  id: string;
  kind: string;
  domainId: string | null | undefined;
}
/** Вырезать и вставить: перенос между папками. */
export function useCutPaste() {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const move = useFolderMove();
  const { units, ids } = useStore(cut);
  const { all } = useAllFolders();
  /** Почему сюда не вставить; null — можно */
  const why = (to: Target): string | null => {
    const [first] = units;
    if (!first) return t("tree.cut.none");
    const at = all?.find((f) => f.uid === to.id);
    const key = placeRefusal(system, first, { ...to, path: at?.path, onServer: at?.onServer });
    return key && t(key);
  };
  return {
    ids,
    movable: (kind: string) => inFolders(system, kind) || isMovableFolder(system, kind),
    why,
    cut: async (what: readonly string[]) => {
      try {
        const all = await unitsByIds(what, system.limits.idsMax);
        const folders = all.filter((u) => isMovableFolder(system, u.kind));
        const objects = all.filter((u) => isFoldered(system, u));
        const list = folders.length === 1 && all.length === 1 ? folders : objects;
        const [first] = list;
        if (!first) {
          toast(t(folders.length ? "tree.cut.one" : "tree.cut.what"));
          return;
        }
        put(list);
        toast(t("tree.cut.done", { who: list.length === 1 ? `«${first.name}»` : t("bulk.title", { n: list.length }) }));
      } catch (e) {
        toast(problemText(e));
      }
    },
    drop: () => {
      put([]);
      toast(t("tree.cut.dropped"));
    },
    paste: (to: Target) => {
      const no = ids.length ? why(to) : t("tree.cut.first");
      if (no) {
        toast(no);
        return;
      }
      put([]);
      void move({ ids, how: "move" }, to.id);
    },
  };
}
