import { gpuId } from "../../core/units/group";
import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { pluginKinds } from "../../core/kinds/plugin";
import { isOf } from "../../core/kinds/abilities";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { keep } from "../../core/kept";
import { nav, useNav } from "../../core/nav/nav";
import { pagePlace, SCRIPTS_LIST } from "../../core/nav/rulesPage";
import { unitsQuery } from "../../core/units/lists";
import { useZoneName } from "../../core/units/timezones";
import { Chips } from "../../form/Chips";
import { LinkBadge } from "../../form/LinkBadge";
import { useNames } from "../../form/RefField";
import { asFields } from "../../form/schema";
import { NameField } from "../../form/NameField";
import { Sections } from "../../ui/Sections";
import { Tiles, type Tile } from "../../ui/Tiles";
import { Integrity, useIntegrityWords } from "./Integrity";
import { integrityOf } from "./integrityState";
import { hasLogs, Logs } from "./Logs";
import { Prop, useLocked } from "./Prop";
import { hasTime, ServerTime } from "./ServerTime";
import { pluginHealth } from "../../form/plugin/health";
import { clusterSummaryOf, ServerStoreSection, StoreModeBadge, useStoreSummary } from "./storeMode";
import { usePlugins } from "./usePlugins";
import { useServices } from "./useServices";
import { useStateText, Versions } from "./Versions";
import { useWebText } from "./web/useWebText";

/** Вкладка «Общие». */
export function GenTab({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds } = useSystem();
  const state = useStateText(unit);
  const { version, logLevel } = unit.properties;
  const integrity = integrityOf(unit.status?.observed);
  const words = useIntegrityWords();
  const { name: zoneName } = useZoneName(unit);
  const storeSum = useStoreSummary(unit);
  const domainId = unit.domainId ?? "";
  const domainServers = useQuery({
    ...unitsQuery({ implements: "vms.server/1", domainId }),
    enabled: domainId !== "" && hasProfile(kinds, "vms.server/1"),
  }).data;
  const cluster = domainServers ? clusterSummaryOf(domainServers) : null;
  return (
    <Sections
      page="server"
      items={[
        { id: "gen", title: t("server.tab.gen"), sum: state, body: <General unit={unit} /> },
        {
          id: "store",
          title: t("srv.store.title"),
          sum: storeSum,
          body: <ServerStoreSection unit={unit} leaderApi={cluster?.leaderApi} voterCount={cluster?.voters} />,
        },
        {
          id: "ver",
          title: t("server.ver.title"),
          sum: typeof version === "string" ? version : undefined,
          body: <Versions unit={unit} />,
        },
        ...(hasTime(unit)
          ? [
              {
                id: "time",
                title: t("server.time.title"),
                sum: zoneName(unit.properties["timezoneId"]),
                body: <ServerTime unit={unit} />,
              },
            ]
          : []),
        ...(integrity
          ? [
              {
                id: "integrity",
                title: t("server.integrity.title"),
                sum: words(integrity.state),
                body: <Integrity unit={unit} />,
              },
            ]
          : []),
        ...(hasLogs(unit, kinds.get(unit.kind))
          ? [
              {
                id: "log",
                title: t("server.log.title"),
                sum: typeof logLevel === "string" ? logLevel : undefined,
                body: <Logs unit={unit} />,
              },
            ]
          : []),
      ]}
    />
  );
}

function General({ unit }: { unit: Unit }) {
  const t = useT();
  const { feature } = useSystem();
  const go = useNav((s) => s.go);
  const domainId = unit.domainId ?? "";
  const domain = useNames(domainId ? [domainId] : []).get(domainId) ?? "—";
  const offline = unit.status?.link === "offline";
  return (
    <>
      <LinkBadge unit={unit} of="server" /> <StoreModeBadge unit={unit} />{" "}
      <span className="sub">{t(offline ? "server.lost" : "server.works")}</span>
      <div className="g" style={{ marginBlockStart: 10 }}>
        <NameField unit={unit} />
        <Prop unit={unit} name="ip" label="IP" />
        {feature("serverRoles") && (
          <Prop unit={unit} name="role" only={[unit.properties["role"] ?? "node", "standby"]} />
        )}
      </div>
      <Load unit={unit} offline={offline} />
      <Labels unit={unit} />
      <Places unit={unit} />
      <p className="sub" style={{ marginBlockStart: 10 }}>
        {t("server.domain")} <b>{domain}</b>
      </p>
      <p className="sub">
        {t("server.devicesWhere")}{" "}
        <button type="button" className="lk" onClick={() => go(nav.getState().place, { link: true })}>
          {t("server.devices")}
        </button>
        . {t("server.devicesHow")}
      </p>
    </>
  );
}

const LOADS = ["cpu", "ram", "net", "disk"] as const;
function Load({ unit, offline }: { unit: Unit; offline: boolean }) {
  const t = useT();
  const telemetry = unit.status?.observed?.["telemetry"] as Partial<Record<string, number>> | undefined;
  const value = (n: number | undefined) => (offline || n === undefined ? "—" : `${n}%`);
  return (
    <>
      <Tiles gap items={LOADS.map((id) => ({ id, label: t(`server.load.${id}`), value: value(telemetry?.[id]) }))} />
      {offline && <p className="sub">{t("server.noLoad")}</p>}
    </>
  );
}

const LABELS = ["properties", "labels"];
function Labels({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds } = useSystem();
  const locked = useLocked(unit, "labels");
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const schema = asFields(kinds.get(unit.kind)?.schema).properties?.["labels"];
  if (!schema) return null;
  const now = shown(unit, draft, LABELS);
  const value = Array.isArray(now) ? now.map(String) : [];
  const set = (next: string[]) => editUnit(unit, LABELS, next);
  const add = (input: HTMLInputElement) => {
    const label = input.value.trim();
    input.value = "";
    if (label && !value.includes(label)) set([...value, label]);
  };
  return (
    <>
      <label className="sub" style={{ display: "block", marginBlockStart: 10 }}>
        {t("server.labels")}
      </label>
      <Chips
        label={t("server.labels")}
        options={(schema.items?.examples ?? []).map((x) => ({ id: String(x), label: String(x) }))}
        value={value}
        disabled={locked}
        onChange={set}
      />
      {!locked && (
        <div className="g" style={{ marginBlockStart: 6 }}>
          <div>
            <input
              type="text"
              placeholder={t("server.newLabel")}
              aria-label={t("server.newLabel")}
              onBlur={(e) => add(e.target)}
              onKeyDown={(e) => {
                if (e.key === "Enter") add(e.currentTarget);
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Places({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const web = useWebText(unit);
  const services = useServices(unit);
  const plugins = usePlugins(unit);
  const idle = plugins?.filter((u) => ["failed", "license"].includes(pluginHealth(u).state)).length ?? 0;
  const cameras = useQuery({
    ...unitsQuery({ implements: "vms.camera/1", serverId: unit.uid }),
    enabled: hasProfile(system.kinds, "vms.camera/1"),
  }).data;
  const scripts = useQuery({
    ...unitsQuery({ implements: "vms.script/1", parentId: unit.uid }),
    enabled: hasProfile(system.kinds, "vms.script/1"),
  }).data;
  const openScripts = () => {
    keep(`${SCRIPTS_LIST}.f`, { server: unit.uid });
    keep(`${SCRIPTS_LIST}.q`, "");
    go(pagePlace({ type: "scripts" }), { link: true });
  };
  const tab = (id: string) => () => go({ ...place, app: "hw", node: unit.uid, tab: id });
  const gpu = unit.status?.observed?.["gpu"] as { model?: string } | null | undefined;
  const openGpu = () => go({ app: "hw", node: gpuId(unit.uid) }, { link: true });
  // Камера «Только по правилу» хранилище имеет: она тоже пишется
  const records = ({ properties: { archiveId } }: Unit) => !!archiveId;
  const tiles: Tile[] = [
    { id: "svc", label: t("server.services"), value: services?.length ?? "…", onOpen: tab("svc") },
    ...(pluginKinds(system).length
      ? [
          {
            id: "plugins",
            label: t("plugins.title"),
            value: idle ? t("plugins.tile", { n: plugins?.length ?? 0, bad: idle }) : (plugins?.length ?? "…"),
            onOpen: tab("plugins"),
          },
        ]
      : []),
    { id: "rec", label: t("server.recording"), value: cameras?.filter(records).length ?? "…", onOpen: tab("disk") },
    { id: "gpu", label: t("server.gpu"), value: gpu?.model ?? t("common.no"), ...(gpu && { onOpen: openGpu }) },
  ];
  // Скрипты ведут в «Автоматизации»: здесь — сколько их на сервере и переход к ним
  if (hasProfile(system.kinds, "vms.script/1") && system.apps.some((a) => a.id === "rules"))
    tiles.push({ id: "scripts", label: t("script.title"), value: scripts?.length ?? "…", onOpen: openScripts });
  if (isOf(system, unit.kind, "vms.webserver/1"))
    tiles.push({ id: "web", label: t("web.title"), value: web.tile, onOpen: tab("web") });
  return <Tiles gap items={tiles} />;
}
