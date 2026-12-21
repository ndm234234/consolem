import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { ServerCameras } from "../../form/storage/cameras/ServerCameras";
import { useStorages } from "../../form/storage/useVolumes";
import { Disks } from "./Disks";

/** Под списком хранилищ сервера: куда пишут его камеры и место на дисках. Одно и то же в «Оборудовании» и «Хранилищах». */
export function ServerRecording({ place }: { place: Unit }) {
  const { kinds } = useSystem();
  const known = hasProfile(kinds, "vms.archive/1");
  const all = useQuery({ ...unitsQuery({ implements: "vms.archive/1" }), enabled: known }).data;
  const { volumes, ready } = useStorages(place.domainId ?? null);
  if (!known || !all) return null;
  const archives = all.filter((a) => a.parentId === place.uid);
  return (
    <>
      <ServerCameras server={place} archives={archives} />
      {/* Томов ещё нет или сервер их не отдал — чисел не показываем: место томов попало бы в «другие файлы» */}
      {ready && <Disks unit={place} archives={archives} volumes={volumes} />}
    </>
  );
}
