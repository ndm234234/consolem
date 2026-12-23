import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { useArchiveWords } from "./archive";
import { useCanFind, useFinder } from "./useFound";
import { isLeftWhole, type Disk, type FoundVolume, type VolumePlace } from "./volume";
import "./volume.css";

/** Чьи записи лежат на диске и за какие дни. */
export function LeftRows({ left }: { left: readonly FoundVolume[] }) {
  const t = useT();
  const intl = useIntl();
  const day = (at: string) => intl.formatDate(at, { dateStyle: "short" });
  return (
    <ul className="vol-left">
      {left.map((f) => (
        <li key={[f.mode, f.dir, f.file].join("|")}>
          {t("stor.left.row", { name: f.archiveName, from: day(f.recordsFrom), to: day(f.recordsTo) })}
        </li>
      ))}
    </ul>
  );
}

interface Props {
  disk: Disk;
  /** Чей это том */
  place: VolumePlace;
  /** Том уже создан, и его переносят сюда */
  moving: boolean;
  /** Открыть «Том с записями» на этом диске */
  onAttach?: ((disk: Disk) => void) | undefined;
}
/** На диске остались записи: почему блочному тому нельзя отдать диск целиком и как эти записи подключить. */
export function DiskLeft({ disk, place, moving, onAttach }: Props) {
  const t = useT();
  const intl = useIntl();
  const { left = [] } = disk;
  const { can } = useCanFind(place);
  const finder = useFinder(place.kind);
  const { kind } = useArchiveWords();
  const whole = isLeftWhole(disk);
  // Папку объектного хранилища блочное не подключит
  const foreign = left.filter((f) => f.storage !== "block");
  const mayAttach = foreign.length < left.length;
  const why = whole
    ? moving
      ? "stor.left.moveWhole"
      : "stor.left.whole"
    : moving
      ? "stor.left.moving"
      : "stor.left.file";
  return (
    <div className={whole || moving ? "nt err vol-left-note" : "nt vol-left-note"}>
      <div>{t("stor.left", { disk: disk.disk })}</div>
      <LeftRows left={left} />
      <div>{t(why)}</div>
      {mayAttach && !onAttach && (
        <div>{can || finder === null ? t("stor.left.where") : t("stor.left.whereKind", { kind: kind(finder) })}</div>
      )}
      {mayAttach && onAttach && (
        <Button small onClick={() => onAttach(disk)}>
          {t("stor.left.attach")}
        </Button>
      )}
      {foreign.length > 0 ? (
        <div>
          {t("stor.left.object", {
            names: intl.formatList(foreign.map((f) => t("stor.left.name", { name: f.archiveName }))),
          })}
        </div>
      ) : (
        onAttach && <div>{t(place.archiveId === null ? "stor.left.freeNew" : "stor.left.free")}</div>
      )}
    </div>
  );
}
