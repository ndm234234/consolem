import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { LinkBadge } from "../../form/LinkBadge";
import { archiveSpec, useArchiveWords } from "../../form/storage/archive";
import { factsOf } from "../../form/storage/archiveFacts";
import { NewArchiveButton } from "../../form/storage/newArchive/NewArchiveButton";
import { archiveKinds } from "../../form/storage/newArchive/openNewArchive";
import { useSizeText } from "../../form/storage/size";
import { useStorages } from "../../form/storage/useVolumes";
import {
  ClusterStoreSummary,
  StoreModeBadge,
  StoreModePicker,
  clusterSummaryOf,
  type StoreMode,
} from "../../form/storeMode";
import { useDomainFacts } from "../../tree/domainFacts";
import { canAddServers, openAddServers } from "../../tree/servers/openAddServers";
import { UnitRow } from "../../tree/UnitRow";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { CopyChip } from "../../ui/CopyChip";
import { Dialog } from "../../ui/Dialog";
import { ListCard } from "../../ui/ListCard";

/** Вкладка «Серверы»: серверы и сетевые хранилища домена. */
export function DomainServers({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { servers } = useDomainFacts(unit.uid);
  const [joinOpen, setJoinOpen] = useState(false);
  const canWizard = canAddServers(system);
  const summary = servers ? clusterSummaryOf(servers) : null;
  const addAction = (
    <Button primary onClick={() => (canWizard ? openAddServers(unit.uid) : setJoinOpen(true))}>
      <Icon name="plus" /> {t("addsrv.title")}
    </Button>
  );
  return (
    <>
      <ServerList
        unit={unit}
        actions={addAction}
        bar={() => (servers ? <ClusterStoreSummary servers={servers} /> : null)}
        row={(s) => {
          const ip = s.properties["ip"];
          return (
            <UnitRow unit={s}>
              <LinkBadge unit={s} of="server" />
              <StoreModeBadge unit={s} />
              {typeof ip === "string" && ip && <CopyChip value={ip} what={t("domain.ip")} />}
            </UnitRow>
          );
        }}
      />
      {joinOpen && (
        <ClusterJoinDialog
          leaderApi={summary?.leader || undefined}
          voterCount={summary?.voters}
          onClose={() => setJoinOpen(false)}
        />
      )}
      {archiveKinds(system).length > 0 && servers && (
        <p className="sub">{t(servers.length ? "domain.diskStorage" : "domain.diskNoServer")}</p>
      )}
      {hasProfile(system.kinds, "vms.archive/1") && <NetworkStorages unit={unit} />}
    </>
  );
}

function ClusterJoinDialog({
  leaderApi,
  voterCount,
  onClose,
}: {
  leaderApi?: string | undefined;
  voterCount?: number | undefined;
  onClose: () => void;
}) {
  const t = useT();
  const [serverId, setServerId] = useState("srv-node");
  const [mode, setMode] = useState<StoreMode>("replica");
  return (
    <Dialog title={t("addsrv.title")} onClose={onClose} foot={<Button onClick={onClose}>{t("common.close")}</Button>}>
      <div className="g" style={{ marginBlockEnd: 12 }}>
        <div>
          <label htmlFor="join-server-id">{t("add.f.server")}</label>
          <input
            id="join-server-id"
            type="text"
            value={serverId}
            onChange={(e) => setServerId(e.target.value)}
            placeholder="srv-node"
          />
        </div>
      </div>
      <StoreModePicker
        value={mode}
        onChange={setMode}
        serverId={serverId.trim() || "srv-node"}
        leaderApi={leaderApi}
        voterCount={voterCount}
      />
    </Dialog>
  );
}

function NetworkStorages({ unit }: { unit: Unit }) {
  const t = useT();
  const { archives, volumes, ready } = useStorages(unit.uid);
  const volumesOf = (a: Unit) => volumes.filter((v) => v.parentId === a.uid);
  return (
    <ListCard
      name={`darc:${unit.uid}`}
      title={t("domain.storageList")}
      items={ready ? archives.filter((a) => a.parentId === null) : undefined}
      keyOf={(a) => a.uid}
      text={(a) => [a.name, ...volumesOf(a).map((v) => v.properties["disk"])]}
      placeholder={t("domain.findStorage")}
      empty={t("domain.noStorages")}
      noun={(n) => t("domain.nStorages", { n })}
      actions={<NewArchiveButton place={unit} />}
      row={(a) => <StorageRow archive={a} volumes={volumesOf(a)} />}
    />
  );
}

function StorageRow({ archive, volumes }: { archive: Unit; volumes: readonly Unit[] }) {
  const t = useT();
  const system = useSystem();
  const size = useSizeText();
  const words = useArchiveWords();
  const cameras = useQuery(unitsQuery({ implements: "vms.camera/1", archiveId: archive.uid })).data?.length;
  const { address } = archiveSpec(system, archive.kind);
  const kind = address === "bucket" ? words.provider(archive.properties["provider"]) : words.kind(archive.kind);
  const disk = volumes.length === 1 ? volumes[0]?.properties["disk"] : null;
  const sub = [
    kind.toLocaleLowerCase(),
    typeof disk === "string" ? disk : t("stor.volumes.count", { n: volumes.length }),
    size(factsOf(archive, volumes).sizeBytes),
    t("domain.nCameras", { n: cameras ?? 0 }),
  ];
  return <UnitRow unit={archive} icon={address === "disk" ? "asdisk" : "asnet"} sub={sub.join(" · ")} />;
}

export function ServerList({
  unit,
  row,
  bar,
  actions,
}: {
  unit: Unit;
  row: (server: Unit) => ReactNode;
  bar?: ((found: readonly Unit[]) => ReactNode) | undefined;
  actions?: ReactNode | undefined;
}) {
  const t = useT();
  const { servers } = useDomainFacts(unit.uid);
  return (
    <ListCard
      name={`srvs:${unit.uid}`}
      title={t("domain.serverList")}
      items={servers}
      keyOf={(s) => s.uid}
      text={(s) => [s.name, s.properties["ip"]]}
      placeholder={t("server.find")}
      empty={t("domain.noServers")}
      noun={(n) => t("domain.nServers", { n })}
      {...(actions !== undefined && { actions })}
      {...(bar !== undefined && { bar })}
      row={row}
    />
  );
}
