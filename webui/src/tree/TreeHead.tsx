import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import type { SliceId } from "../core/kinds/system";
import { useNav } from "../core/nav/nav";
import { Icon } from "../ui/Icon";
import { StatusChoice } from "./StatusChoice";
import { collapseAll, setFolders } from "./treeState";
import { useSliceCounts } from "./useSliceCounts";
import { useSliceGo } from "./useSliceGo";
import { useSliceName } from "./useSliceName";
import type { useTreeView } from "./useTree";
import "./treeHead.css";

interface Props {
  tree: ReturnType<typeof useTreeView>;
  onCollapse: () => void;
  /** null — открытого объекта нет */
  onReveal: (() => void) | null;
}
export function TreeHead({
  tree: { section, slices, slice, group, groups, folders, view },
  onCollapse,
  onReveal,
}: Props) {
  const t = useT();
  const { trees } = useSystem();
  const sliceName = useSliceName();
  const count = useSliceCounts(slice, group);
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const goSlice = useSliceGo();
  const button = (id: SliceId) => {
    const { text: number, hint, wide } = count(id);
    return (
      <button
        key={id}
        type="button"
        className={id === slice ? "ph-choice on" : "ph-choice"}
        aria-pressed={id === slice}
        title={hint || undefined}
        onClick={() => {
          if (id !== slice) void goSlice(id);
        }}
      >
        <span>{sliceName(id)}</span>
        <span className="ph-cnt" data-wide={wide || undefined}>
          {number}
        </span>
      </button>
    );
  };
  const other = groups.find((g) => (g === "folder") !== (group === "folder"));
  const canFolders = groups.includes("folder") && other !== undefined;
  // В срезе без папок кнопка показывает положение, которое ждёт возврата
  const foldersOn = canFolders ? group === "folder" : folders;
  // В разделе, который объявила система, единственный срез выбирать не из чего
  const shown = slices.length > 1 || (trees.length < 2 && section?.id === "hw") ? slices : [];
  const last = shown.at(-1);
  return (
    <div className="ph">
      <div className="ph-row">
        <div className="ph-slices" role="group" aria-label={t("tree.slices")}>
          {shown.slice(0, -1).map(button)}
        </div>
        <span className="ph-tail">
          {last && button(last)}
          <span className="ph-fold">
            <button
              type="button"
              className={foldersOn ? "ph-choice on" : "ph-choice"}
              id="viewBtn"
              aria-pressed={foldersOn}
              disabled={!canFolders}
              title={
                canFolders || group === "folder"
                  ? `${t("tree.grouping")}: ${t(`tree.grouping.${group}`)}`
                  : t(slice === "det" ? "place.det.noFolders" : "tree.noFolders")
              }
              onClick={() => {
                if (!other) return;
                setFolders(other === "folder");
                go({ ...place, slice, group: other });
              }}
            >
              <Icon name="folder" />
              <span>{t("tree.folders")}</span>
            </button>
            <StatusChoice slice={slice} full={/^\d[^+]*$/.test(count(slice).text)} />
            <button
              type="button"
              className="ph-tool"
              id="treeCollapseBtn"
              aria-label={t("tree.collapse")}
              title={t("tree.collapse")}
              onClick={() => {
                collapseAll(view);
                onCollapse();
              }}
            >
              <Icon name="collapse" />
            </button>
            <button
              type="button"
              className="ph-tool"
              id="treeRevealBtn"
              disabled={!onReveal}
              aria-label={t("tree.reveal")}
              title={t(onReveal ? "tree.reveal" : "tree.revealNone")}
              onClick={onReveal ?? undefined}
            >
              <Icon name="locate" />
            </button>
          </span>
        </span>
      </div>
    </div>
  );
}
