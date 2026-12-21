import { useQuery } from "@tanstack/react-query";
import { useT } from "../core/i18n/I18n";
import { unallocId, type GroupPlace } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { AddDevices } from "../tree/AddButton";
import { FolderContents } from "../tree/contents/FolderContents";
import { Unallocated } from "../tree/servers/Unallocated";
import { GroupMenu } from "../tree/UnitMenu";
import { gpuOf } from "../tree/gpu";
import { CrumbLine, UpTo } from "./Crumbs";
import { FullScreenButton } from "./fullScreen";
import { GpuPage } from "./GpuPage";

/** Открыта группа дерева: «Без папки», «Нераспределённые серверы» или видеокарта. */
export function GroupPage({ group: { group, ownerId } }: { group: GroupPlace }) {
  const t = useT();
  const owner = useQuery(unitQuery(ownerId)).data;
  const domain = useQuery({ ...unitQuery(owner?.domainId ?? ""), enabled: group === "gpu" && !!owner?.domainId }).data;
  const name =
    group === "gpu"
      ? (gpuOf(owner)?.model ?? "GPU")
      : t(group === "unalloc" ? "server.unallocated" : "tree.group.nofolder");
  const steps = [...(domain ? [domain] : []), ...(owner ? [owner] : [])];
  return (
    <>
      <div className="hd">
        <div className="hd-act">
          {group === "nofolder" && owner && <UpTo to={{ id: ownerId, name: owner.name, tab: "flds" }} />}
          <CrumbLine steps={steps.map((s) => ({ id: s.uid, name: s.name }))} name={name} title={name} />
          {group === "gpu" && owner && <AddDevices unit={owner} />}
          {group === "unalloc" && <GroupMenu id={unallocId(ownerId)} />}
          <FullScreenButton />
        </div>
      </div>
      <div className={group === "unalloc" ? "sc sc-unalloc" : "sc"}>
        {group === "gpu" ? (
          <GpuPage serverId={ownerId} />
        ) : group === "unalloc" ? (
          <Unallocated domainId={ownerId} />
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
