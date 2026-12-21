import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { archiveSpec, takesNew } from "../../form/storage/archive";
import { CamerasTable } from "../../form/storage/cameras/CamerasTable";
import { NewArchiveButton } from "../../form/storage/newArchive/NewArchiveButton";
import { useStorages } from "../../form/storage/useVolumes";
import { Combo } from "../../ui/Combo";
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
      {/* Томов ещё нет или сервер их не отдал — чисел не показываем: место томов попало бы в «другие файлы» */}
      {known && data && ready && <Disks unit={unit} archives={data} volumes={volumes} />}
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
      <p className="sub">{t("server.storageNote")}</p>
      {known && data && <Recording unit={unit} archives={data} />}
    </>
  );
}

/** «Запись камер сервера»: камеры пишут в любое из его хранилищ. */
function Recording({ unit, archives }: { unit: Unit; archives: readonly Unit[] }) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const [picked, setPicked] = useState("");
  // Временный архив резервного сервера новым камерам не предлагаем: его создаёт и ведёт сервер
  const targets = archives.filter(
    (a) => takesNew(a) && archiveSpec(system, a.kind).recordModes.some((m) => m !== "backup"),
  );
  const first = targets.find((a) => a.uid === picked) ?? targets[0];
  return (
    <section className="card">
      <div className="ch">{t("server.records")}</div>
      <div className="cb">
        <CamerasTable
          place={unit}
          targets={first ? [first.uid, ...targets.filter((a) => a !== first).map((a) => a.uid)] : []}
          bar={
            <div className="lan-arch">
              <label htmlFor={id}>{t("acam.target")}</label>
              <Combo
                id={id}
                value={first?.uid ?? ""}
                options={targets.map((a) => ({ value: a.uid, label: a.name }))}
                placeholder={t("acam.noArchives")}
                disabled={!first}
                onChange={setPicked}
              />
            </div>
          }
        />
      </div>
    </section>
  );
}
