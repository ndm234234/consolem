import { useQueries, useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitsQuery } from "../core/units/lists";
import { unitQuery } from "../core/units/queries";
import { useStorages } from "../form/storage/useVolumes";
import { folderNames } from "./folderMoves";

/** Удаление хранилища, тома, папки или детектора словами; другой объект — null. inner — папки внутри этой. */
export function useStorageDelete(unit: Unit | undefined, inner: readonly Unit[]) {
  const t = useT();
  const system = useSystem();
  const archive = unit && isOf(system, unit.kind, "vms.archive/1") ? unit : null;
  const volume = unit && isOf(system, unit.kind, "vms.volume/1") ? unit : null;
  const { volumes } = useStorages(archive?.domainId ?? null);
  const cameras = useQuery({
    ...unitsQuery({ implements: "vms.camera/1", archiveId: archive?.uid ?? "" }),
    enabled: archive !== null,
  }).data;
  const owner = useQuery({ ...unitQuery(volume?.parentId ?? ""), enabled: volume?.parentId != null }).data;
  const folder = unit && isOf(system, unit.kind, "core.folder/1") ? unit : null;
  // Устройства папки и всех вложенных
  const inside = useQueries({
    queries: (folder ? [folder, ...inner] : []).map((f) => unitsQuery({ folderId: f.uid })),
  });
  if (folder) {
    const read = inside.every((q) => q.data !== undefined);
    const kept = read
      ? new Set(
          inside
            .flatMap((q) => q.data)
            .filter((u) => !isOf(system, u.kind, "core.folder/1"))
            .map((u) => u.uid),
        ).size
      : undefined;
    return {
      title: t("delete.folder"),
      text: inner.length
        ? t("delete.folder.textInner", { name: folder.name, ...folderNames(inner) })
        : t("delete.folder.text", { name: folder.name }),
      warn: kept ? t("delete.folder.stay", { n: kept }) : null,
      done: null,
    };
  }
  if (unit && isOf(system, unit.kind, "vms.detector/1")) {
    // Как в старой: «Удалить детектор?», «Будет удалён «…».»
    return {
      title: t("delete.detector"),
      text: t("delete.detector.text", { name: unit.name }),
      warn: null,
      done: null,
    };
  }
  if (archive) {
    const n = volumes.filter((v) => v.parentId === archive.uid).length;
    return {
      title: t("delete.archive"),
      text: t("delete.archive.text", { name: archive.name, n }),
      warn: cameras?.length ? t("delete.archive.cameras", { n: cameras.length }) : null,
      done: t("delete.archive.done"),
    };
  }
  if (!volume) return null;
  const { disk, bucket } = volume.properties;
  const name = !bucket && typeof disk === "string" && disk ? disk : volume.name;
  return {
    title: t("delete.volume"),
    text: t("delete.volume.text", { name, archive: owner?.name ?? "" }),
    warn: null,
    done: t("delete.volume.done"),
  };
}
