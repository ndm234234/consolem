import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { ServerCameras } from "../../form/storage/cameras/ServerCameras";
import { NewArchiveButton } from "../../form/storage/newArchive/NewArchiveButton";
import { useStorages } from "../../form/storage/useVolumes";
import { ListCard } from "../../ui/ListCard";
import { Disks } from "./Disks";
import { StorageRow } from "./StorageRow";

/** Вкладка «Хранилище и запись». */
export function StorageTab({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds } = useSystem();
  const known = hasProfile(kinds, "vms.archive/1");
  // Весь список системы: так порядок — как в дереве
  const all = useQuery({ ...unitsQuery({ implements: "vms.archive/1" }), enabled: known }).data;
  const data = all?.filter((a) => a.parentId === unit.uid);
  const { volumes, ready } = useStorages(unit.domainId ?? null);
  const disks = (a: Unit) => volumes.filter((v) => v.parentId === a.uid).map((v) => v.properties["disk"]);
  return (
    <>
      <ListCard
        name={`sarc:${unit.uid}`}
        title={t("server.storages")}
        items={known ? data : []}
        keyOf={(a) => a.uid}
        text={(a) => [a.name, ...disks(a)]}
        placeholder={t("server.findStorage")}
        empty={t("server.noStorages")}
        noun={(n) => t("server.noun.storage", { n })}
        row={(a) => <StorageRow archive={a} volumes={volumes} />}
        actions={<NewArchiveButton place={unit} />}
      />
      {known && data && <ServerCameras server={unit} archives={data} />}
      {/* Томов ещё нет или сервер их не отдал — чисел не показываем: место томов попало бы в «другие файлы» */}
      {known && data && ready && <Disks unit={unit} archives={data} volumes={volumes} />}
    </>
  );
}
