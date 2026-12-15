import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { canDeleteDomain } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasProfile } from "../../core/kinds/system";
import { restOf, shareOf } from "../../core/licenses/rest";
import { useDomainKey, useLicenseText } from "../../core/licenses/useLicense";
import { useServersReason } from "../../core/licenses/useServersReason";
import { useNow } from "../../core/now";
import { useNav } from "../../core/nav/nav";
import { nodePlace } from "../../core/nav/usualTab";
import { unallocId } from "../../core/units/group";
import { NameField } from "../../form/NameField";
import { LinkBadge } from "../../form/LinkBadge";
import { NewArchiveButton } from "../../form/storage/newArchive/NewArchiveButton";
import { canAddFolder } from "../../tree/contents/NewFolderRow";
import { DomainDeleteDialog } from "../../tree/DomainDeleteDialog";
import { summaryOf, useDomainFacts } from "../../tree/domainFacts";
import { canAddServers, openAddServers } from "../../tree/servers/openAddServers";
import { tasks } from "../../tree/unitTasks";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Tiles, type Tile } from "../../ui/Tiles";
import { useAddDomain } from "./useAddDomain";

/** Вкладка «Общие». */
export function GenTab({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const facts = useDomainFacts(unit.uid);
  const license = useLicenseTiles(unit.uid);
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const open = (node: string, tab: string) => () => go({ ...place, app: "hw", node, tab }, { link: true });
  const tab = (id: string) => open(unit.uid, id);
  const tiles: Tile[] = [];
  const add = (id: string, label: string, value: string | number | undefined, onOpen: () => void, warn?: boolean) =>
    tiles.push({ id, label, value: value ?? "…", onOpen, warn });
  if (hasProfile(system.kinds, "vms.server/1")) {
    add("servers", t("domain.servers"), facts.servers?.length, tab("srvs"));
    add("unalloc", t("domain.unallocated"), facts.unallocated?.length, open(unallocId(unit.uid), "gen"));
    add("services", t("domain.services"), facts.services?.length, tab("srvs"));
  }
  if (hasProfile(system.kinds, "vms.archive/1"))
    add("storages", t("domain.storages"), facts.storages?.length, tab("srvs"));
  // Папки и устройства — в дереве: срез «Оборудование» по папкам
  // Вкладку выбирает карточка, как в старой: выбранная у доменов, иначе «Папки»
  const inTree = () => go(nodePlace({ ...place, slice: "cam", group: "folder" }, unit.uid), { link: true });
  add("folders", t("domain.folders"), facts.folders?.length, inTree);
  const devices = summaryOf(unit)?.total;
  if (devices !== undefined) add("devices", t("domain.devices"), devices, inTree);
  for (const { id, label, value, warn } of license) add(id, label, value, tab("lic"), warn);

  return (
    <>
      <section className="card">
        <div className="ch">{text(system.kinds.get(unit.kind)?.label) || t("domain.one")}</div>
        <div className="cb">
          <LinkBadge unit={unit} of="domain" />
          <div className="g" style={{ marginBlockStart: 10 }}>
            <NameField unit={unit} />
          </div>
          <div style={{ marginBlockStart: 30 }}>
            <Tiles items={tiles} />
          </div>
        </div>
      </section>
      <Actions unit={unit} />
    </>
  );
}

function useLicenseTiles(domainId: string) {
  const t = useT();
  const key = useDomainKey(domainId);
  const say = useLicenseText();
  const now = useNow();
  if (key === undefined) return [];
  const cameras = key?.features.find((f) => f.code === "cameras");
  const none = t("domain.noLicense");
  const share = cameras && shareOf(cameras, domainId);
  const rest = cameras && restOf(cameras, domainId);
  return [
    {
      id: "licUsed",
      label: t("domain.licCameras"),
      value:
        cameras && share
          ? t("domain.ofTotal", { n: share.used, total: say.total(share.limit ?? cameras.total) })
          : none,
    },
    {
      id: "licRest",
      label: t("domain.licFree"),
      value: cameras ? say.rest(cameras, domainId) : none,
      warn: rest !== undefined && (rest.type !== "free" || rest.n === 0),
    },
    { id: "licKey", label: t("domain.licKey"), value: say.state(key, now) },
  ];
}

function Actions({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const domains = useDomains().data ?? [];
  const addDomain = useAddDomain();
  const [removing, setRemoving] = useState(false);
  const last = domains.length < 2;
  const folder = canAddFolder(system);
  const remove = canDeleteDomain(system, unit.kind);
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const reason = useServersReason()(unit.uid);
  const servers = canAddServers(system);
  const newFolder = () => {
    tasks.setState({ addingIn: unit.uid });
    go({ ...place, app: "hw", node: unit.uid, tab: "flds" });
  };
  return (
    <section className="card">
      <div className="ch">{t("domain.actions")}</div>
      <div className="cb">
        <div className="dom-acts">
          {servers && (
            <Button
              small
              disabled={reason !== null}
              title={reason ?? undefined}
              onClick={() => openAddServers(unit.uid)}
            >
              <Icon name="plus" />
              {t("domain.addServers")}
            </Button>
          )}
          {folder && (
            <Button small onClick={newFolder}>
              <Icon name="plus" />
              {t("contents.addFolder")}
            </Button>
          )}
          <NewArchiveButton place={unit} />
          <span style={{ flex: 1 }} />
          {addDomain && (
            <Button small busy={addDomain.busy} onClick={() => void addDomain.run()}>
              <Icon name="plus" />
              {t("domain.one")}
            </Button>
          )}
          {remove && (
            <Button
              small
              danger
              disabled={last}
              title={last ? t("domain.last") : undefined}
              onClick={() => setRemoving(true)}
            >
              {t("domain.delete")}
            </Button>
          )}
        </div>
      </div>
      {removing && <DomainDeleteDialog domain={unit} onClose={() => setRemoving(false)} />}
    </section>
  );
}
