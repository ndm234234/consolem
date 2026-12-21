import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitQuery } from "../core/units/queries";

const id = (v: unknown) => (typeof v === "string" ? v : "");
const useUnit = (uid: string) => useQuery({ ...unitQuery(uid), enabled: uid !== "" }).data;

/** На какой сервер идёт запись объекта. */
export function ServerNote({ unit }: { unit: Unit }) {
  const t = useT();
  const server = useServerOf(unit);
  return (
    <p className="sub">
      {server ? (
        <>
          {t("folder.server")} <b>{server.name}</b>
        </>
      ) : (
        t("folder.noServer")
      )}
    </p>
  );
}

/** Сервер объекта: свой, сервер хранилища, в которое он пишет, или сервер устройства над ним. */
function useServerOf(unit: Unit): Unit | undefined {
  const system = useSystem();
  const { archiveId } = unit.properties;
  // Касса тоже стоит на сервере, но записи у неё нет
  const placed = unit.kind === "ipsrv" || ["vms.camera/1", "vms.acs/1"].some((p) => isOf(system, unit.kind, p));
  const serverId = placed ? unit.properties["serverId"] : undefined;
  const archive = useUnit(!serverId ? id(archiveId) : "");
  const above = useUnit(id(unit.parentId));
  const aboveId = above && (isOf(system, above.kind, "vms.server/1") ? above.uid : id(above.properties["serverId"]));
  return useUnit(id(serverId) || id(archive?.parentId) || (aboveId ?? ""));
}
