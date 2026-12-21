import { useQuery } from "@tanstack/react-query";
import { useT } from "../core/i18n/I18n";
import { useNav } from "../core/nav/nav";
import { rememberTab, usualTab } from "../core/nav/usualTab";
import { unallocId, type GroupPlace } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { usePlacePages, useVariant } from "../core/variant";
import { AddDevices } from "../tree/AddButton";
import { FolderContents } from "../tree/contents/FolderContents";
import { PlaceDetectors } from "../tree/detectors/PlaceDetectors";
import { Unallocated } from "../tree/servers/Unallocated";
import { GroupMenu } from "../tree/UnitMenu";
import { gpuOf } from "../tree/gpu";
import { useTreeView } from "../tree/useTree";
import { CrumbLine, UpTo } from "./Crumbs";
import { FullScreenButton } from "./fullScreen";
import { GpuPage } from "./GpuPage";

/** Открыта группа дерева: «Без папки», «Нераспределённые серверы» или видеокарта. */
export function GroupPage({ group: { group, ownerId } }: { group: GroupPlace }) {
  const t = useT();
  const owner = useQuery(unitQuery(ownerId)).data;
  const domain = useQuery({ ...unitQuery(owner?.domainId ?? ""), enabled: group === "gpu" && !!owner?.domainId }).data;
  const { tab, tabs, open } = useDetectorTabs(group);
  const name =
    group === "gpu"
      ? (gpuOf(owner)?.model ?? "GPU")
      : t(group === "unalloc" ? "server.unallocated" : "tree.group.nofolder");
  const steps = [...(domain ? [domain] : []), ...(owner ? [owner] : [])];
  // Вкладка «Детекторы» есть у домена только вместе с его вкладками
  const up = tab === "det" && tabs.length > 0 ? "det" : "flds";
  return (
    <>
      <div className="hd">
        <div className="hd-act">
          {group === "nofolder" && owner && <UpTo to={{ id: ownerId, name: owner.name, tab: up }} />}
          <CrumbLine steps={steps.map((s) => ({ id: s.uid, name: s.name }))} name={name} title={name} />
          {group === "gpu" && owner && <AddDevices unit={owner} />}
          {group === "unalloc" && <GroupMenu id={unallocId(ownerId)} />}
          <FullScreenButton />
        </div>
        {tabs.length > 0 && (
          <div className="tabs">
            {tabs.map(({ id, label }) => (
              <button key={id} type="button" className={id === tab ? "tab on" : "tab"} onClick={() => open(id, label)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={group === "unalloc" ? "sc sc-unalloc" : "sc"}>
        {group === "gpu" ? (
          <GpuPage serverId={ownerId} />
        ) : group === "unalloc" ? (
          <Unallocated domainId={ownerId} />
        ) : tab === "det" ? (
          <PlaceDetectors scope={{ of: "nofolder", domainId: ownerId }} place={`nofolder:${ownerId}`} />
        ) : (
          <FolderContents
            of="nofolder"
            uid={ownerId}
            name={name}
            domainId={ownerId}
            up={{ node: ownerId, tab: "flds" }}
          />
        )}
      </div>
    </>
  );
}

const TAB_KEY = "det:nofolder";
/** «Без папки» на срезе «Детекторы»: те же вкладки, что у папки. На других срезах вкладок нет. */
function useDetectorTabs(group: GroupPlace["group"]) {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const { slice, group: grouping } = useTreeView();
  const variant = useVariant();
  const on = usePlacePages() && slice === "det" && grouping === "folder" && group === "nofolder";
  const tabs =
    on && variant === "tabs"
      ? [
          { id: "det", label: t("tree.slice.det") },
          { id: "gen", label: t("contents.tab") },
        ]
      : [];
  const asked = tabs.find((x) => x.id === place.tab)?.id;
  return {
    tabs,
    tab: tabs.length ? (asked ?? usualTab(TAB_KEY, tabs, "det")) : on ? "det" : "gen",
    open: (id: string, label: string) => {
      rememberTab(TAB_KEY, { id, label });
      go({ ...place, app: "hw", tab: id });
    },
  };
}
