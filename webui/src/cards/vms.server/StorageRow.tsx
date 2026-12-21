import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { archiveIcon } from "../../core/kinds/archiveIcon";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { archiveSpec, useArchiveWords } from "../../form/storage/archive";
import { factsOf } from "../../form/storage/archiveFacts";
import { ColorDot } from "../../form/storage/ColorField";
import { colorOfArchive } from "../../form/storage/colors";
import { useSizeText } from "../../form/storage/size";
import { placeOf } from "../../form/storage/useVolumes";
import { volumeName } from "../../form/storage/volume";
import { UnitRow } from "../../tree/UnitRow";

const TAGS = ["local", "network", "backup", "edge", "incidents"] as const;

/** Хранилище сервера: вид, тома, размер, занято, срок и сколько камер пишет. */
export function StorageRow({ archive, volumes }: { archive: Unit; volumes: readonly Unit[] }) {
  const t = useT();
  const system = useSystem();
  const words = useArchiveWords();
  const sizeText = useSizeText();
  const cameras = useQuery(unitsQuery({ implements: "vms.camera/1", archiveId: archive.uid })).data;
  const { sizeBytes, used, failover } = factsOf(archive, volumes);
  const { provider, retentionDays: days } = archive.properties;
  const own = volumes.filter((v) => v.parentId === archive.uid && v.properties["enabled"] !== false);
  const [first] = own.length === 1 ? own : [];
  const place = placeOf(system, archive);
  const bucket = archiveSpec(system, archive.kind).address === "bucket";
  const tag = TAGS.find((x) => archive.kind === `archive.${x}`);
  const disk = first?.properties["disk"];
  const sub = [
    bucket ? words.provider(provider) : tag ? t(`server.tag.${tag}`) : words.kind(archive.kind),
    !first
      ? t("server.volumes", { n: own.length })
      : bucket || typeof disk !== "string"
        ? volumeName(place, first.properties)
        : disk,
    sizeText(sizeBytes),
    used !== null && t("server.used", { n: used }),
    typeof days === "number" && t("server.days", { n: days }),
    cameras && t("server.cameras.n", { n: cameras.length }),
  ];
  const icon = archiveIcon(system, archive.kind);
  const title = (
    <>
      <ColorDot color={colorOfArchive(archive)} />
      {archive.name}
      {failover && (
        <>
          {" "}
          <span className="tag">{t("arc.failover")}</span>
        </>
      )}
    </>
  );
  return <UnitRow unit={archive} title={title} {...(icon && { icon })} sub={sub.filter(Boolean).join(" · ")} />;
}
