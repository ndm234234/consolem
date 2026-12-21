import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { HomesTable } from "./HomesTable";
import { useFound } from "./useFound";

/** «Устройства» хранилища: камеры системы и то, что нашлось в сети. */
export function ArchiveCameras({ archive }: { archive: Unit }) {
  const { can } = useSystem();
  const { domainId } = archive;
  if (!domainId || !can("startDiscovery")) return <HomesTable place={archive} archives={[archive]} onServer={false} />;
  return <WithFound archive={archive} domainId={domainId} />;
}

function WithFound({ archive, domainId }: { archive: Unit; domainId: string }) {
  const found = useFound(archive, domainId);
  return <HomesTable place={archive} archives={[archive]} onServer={false} found={found} />;
}
