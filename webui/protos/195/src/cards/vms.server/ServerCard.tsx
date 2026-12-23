import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { placeFor } from "../../form/add/entries";
import { useNames } from "../../form/RefField";
import { DeviceList } from "../../tree/contents/DeviceList";
import { useAccept } from "../../tree/servers/AcceptDialog";
import { useSeats } from "../../tree/servers/useSeats";
import { isAllocated } from "../../tree/servers/useServerMove";
import { Topology } from "../../tree/topology/Topology";
import { Button } from "../../ui/Button";
import { GenTab } from "./GenTab";
import { NetworkTab } from "./NetworkTab";
import { PluginsTab } from "./PluginsTab";
import { ServicesTab } from "./ServicesTab";
import { StorageTab } from "./StorageTab";
import { textOf } from "./textOf";
import { WebTab } from "./web/WebTab";

export function ServerCard({ unit, tab }: { unit: Unit; tab: string }) {
  const system = useSystem();
  switch (tab) {
    case "cams":
      return (
        <DeviceList
          key={unit.uid}
          name={unit.name}
          where={{ serverId: unit.uid }}
          domainId={unit.domainId ?? null}
          place={placeFor(system, unit)}
        />
      );
    case "svc":
      return <ServicesTab unit={unit} />;
    case "plugins":
      return <PluginsTab key={unit.uid} unit={unit} />;
    case "disk":
      return <StorageTab unit={unit} />;
    case "net":
      return <NetworkTab unit={unit} />;
    case "web":
      return <WebTab key={unit.uid} unit={unit} />;
    case "topo":
      return <Topology unit={unit} />;
    default:
      return isAllocated(unit) ? <GenTab unit={unit} /> : <Unallocated unit={unit} domainId={unit.domainId ?? ""} />;
  }
}

/** Сервер найден в сети домена, но ещё не добавлен. */
function Unallocated({ unit, domainId }: { unit: Unit; domainId: string }) {
  const t = useT();
  const { can } = useSystem();
  const domain = useNames([domainId]).get(domainId) ?? "—";
  const { accept, dialog } = useAccept(domainId);
  const why = useSeats(domainId)([unit]);
  const fields = [
    { id: "name", label: t("card.name"), value: unit.name },
    { id: "ip", label: "IP", value: textOf(unit.properties["ip"]) },
    { id: "port", label: t("server.port"), value: Number(unit.properties["port"] ?? 0) || "" },
  ];
  return (
    <section className="card">
      <div className="ch">{t("server.unallocatedOne")}</div>
      <div className="cb">
        <div className="g">
          {fields.map(({ id, label, value }) => (
            <div key={id}>
              <label htmlFor={`found-${id}`}>{label}</label>
              <input id={`found-${id}`} type="text" aria-readonly value={value} onChange={() => undefined} />
            </div>
          ))}
        </div>
        <p className="sub">
          {t("server.domain")} <b>{domain}</b>
        </p>
        {can("createOperation") && domainId !== "" && (
          <Button
            primary
            style={{ width: "100%", marginBlockStart: 12 }}
            disabled={why !== ""}
            title={why || undefined}
            onClick={() => accept([unit])}
          >
            {t("server.add")}
          </Button>
        )}
        {dialog}
      </div>
    </section>
  );
}
