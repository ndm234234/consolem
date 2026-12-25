import { useState, type ReactNode } from "react";
import { useDraftProblem } from "../../core/draft/problems";
import { useT } from "../../core/i18n/I18n";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { BucketFields } from "./BucketFields";
import { FolderField } from "./FolderField";
import { Choice, Input } from "./inputs";
import { FileField } from "./FileField";
import { KeyFields } from "./KeyFields";
import { SizeField } from "./SizeField";
import { useSizeText } from "./size";
import { DiskLeft } from "./DiskLeft";
import { useDisksWithRecords, useStorages, useTakenPlaces, useVolumeCrypt } from "./useVolumes";
import { needsKey } from "./useVolumeWords";
import {
  changeVolume,
  fileProblem,
  isEmpty,
  isLeftWhole,
  isMoved,
  isNasPath,
  isUsable,
  nasKey,
  partBlock,
  pathKey,
  str,
  takenBy,
  volumeFile,
  type Disk,
  type TakenPlace,
  type VolumePlace,
  type VolumeProps,
} from "./volume";

interface Props {
  place: VolumePlace;
  value: VolumeProps;
  /** Том, который правят; нет — новый */
  self?: Unit;
  /** Поле можно менять: у созданного тома сервер может его закрыть (Unit.writable) */
  open?: (name: string) => boolean;
  onChange: (change: VolumeProps) => void;
  /** Открыть «Том с записями» на этом диске; нет — подключают в другом окне */
  onAttach?: ((disk: Disk) => void) | undefined;
}
/** Поля тома: где он лежит и сколько занимает. Свои у диска сервера, NAS и облака. */
export function VolumeFields({ place, value, self, open = always, onChange, onAttach }: Props) {
  const t = useT();
  // Созданный том остаётся на месте: о записях на диске не спрашиваем
  const takesDisk = !self || isMoved(value, self.properties);
  const {
    disks,
    searching,
    unknown: noRecordsAnswer,
  } = useDisksWithRecords(place, () => (takesDisk ? str(value["disk"]) : undefined), self);
  // Созданный том: о папке, где он уже лежит, не спрашиваем
  const atHome = (dir: unknown) => self !== undefined && pathKey(dir) === pathKey(self.properties["dir"]);
  const [typed, setTyped] = useState<string | null>(null);
  const file = typed === null ? str(value["file"]) : volumeFile(typed);
  const inFolder = place.address === "disk" && value["mode"] === "file";
  const sameFile = self !== undefined && pathKey(file) === pathKey(self.properties["file"]);
  // Созданный том: о своей папке спрашиваем, только когда его файл переименовали, — новое имя может быть занято
  const { taken, unknown } = useTakenPlaces(place, atHome(value["dir"]) && (!inFolder || sameFile) ? null : value);
  const folderProblem = (dir: string) => {
    const other = atHome(dir) ? null : takenBy(taken, { ...value, dir });
    if (other && isFileClash(other)) return null;
    return other && t(other.left ? "stor.dir.left" : "stor.nas.taken", { name: other.owner });
  };
  // Файл в той же папке: занято имя файла, а не папка
  const isFileClash = (x: TakenPlace) =>
    (self !== undefined || !x.left) && value["mode"] === "file" && x.properties["mode"] === "file";
  const fileError = () => {
    if (!inFolder || (sameFile && atHome(value["dir"]))) return null;
    const problem = fileProblem(file);
    if (problem) return t(`stor.file.${problem}`);
    const other = takenBy(taken, { ...value, file });
    return other && isFileClash(other)
      ? t(other.left ? "stor.file.left" : "stor.file.taken", { name: other.owner })
      : null;
  };
  const badFile = fileError();
  const crypt = useVolumeCrypt(place, self);
  const picked = place.address === "disk" ? disks.find((d) => d.disk === value["disk"]) : undefined;
  // Правки созданного тома идут в план сами, кнопки «Добавить в план» здесь нет: с ошибкой не пускает сам план
  const problem = () => {
    if (badFile) return badFile;
    if (picked && picked.disk !== self?.properties["disk"] && !isUsable(picked)) return t("stor.block.diskClosed");
    if (place.address === "disk" && value["mode"] !== "part") {
      const badFolder = folderProblem(str(value["dir"]));
      if (badFolder) return badFolder;
    }
    return null;
  };
  useDraftProblem(self?.uid ?? "", self ? problem() : null);
  const set = (change: VolumeProps) => {
    // Папку сменили — недописанное имя к ней не относится
    if ("dir" in change || "disk" in change || "mode" in change) setTyped(null);
    onChange(self ? changeVolume(place, value, change, disks) : change);
  };
  const whole = picked !== undefined && isLeftWhole(picked);
  // Записи занимают диск целиком: новому тому здесь места нет, полей для него — тоже
  const noPlace = !self && whole;
  const part = value["mode"] === "part";
  const onBucket = place.address === "bucket";
  const inFile = place.address === "nas" || value["mode"] === "file";
  const ownService = ["azure", "minio", "s3c"].includes(place.provider ?? "");
  const size = (
    <SizeField
      label={onBucket ? "stor.volume.size" : inFile ? "stor.size.file" : "stor.size"}
      field="sizeBytes"
      hint={
        onBucket && ownService
          ? undefined
          : SIZE_HINTS[place.address === "disk" && value["mode"] === "file" ? "file" : place.address]
      }
      bytes={value["sizeBytes"]}
      disk={picked}
      disabled={!open("sizeBytes")}
      onChange={(sizeBytes) => set({ sizeBytes })}
    />
  );
  return (
    <div className="g" style={{ marginBlockStart: 10 }}>
      {place.address === "disk" && (
        <DiskFields
          place={place}
          value={value}
          disks={disks}
          noPlace={noPlace}
          unknown={unknown}
          refuse={folderProblem}
          open={open}
          onChange={set}
        >
          {/* Созданный том ставят файлом рядом с записями: им ничего не грозит */}
          {picked?.left?.length && (!self || part || whole) ? (
            <DiskLeft disk={picked} place={place} moving={self !== undefined} onAttach={onAttach} />
          ) : part && noRecordsAnswer ? (
            <div className="nt err vol-left-note">{t("stor.left.unknown", { disk: str(value["disk"]) })}</div>
          ) : (
            part && self && searching && <div className="bk-hint">{t("stor.found.searching")}</div>
          )}
        </DiskFields>
      )}
      {inFolder && !noPlace && (
        <FileField
          value={value["file"]}
          typed={typed}
          onTyped={setTyped}
          error={badFile}
          whole={self !== undefined}
          disabled={!open("file")}
          onChange={(file) => set({ file })}
        />
      )}
      {place.address === "nas" && (
        <>
          <NasFields place={place} value={value} open={open} onChange={set} />
          <NasPath
            place={place}
            value={value}
            open={open}
            taken={(path) => nasKey(path) !== nasKey(self?.properties["disk"])}
            onChange={set}
          />
        </>
      )}
      {onBucket && <BucketFields provider={place.provider ?? "s3"} value={value} open={open} onChange={set} />}
      {!(place.address === "disk" && value["mode"] === "part") && !noPlace && size}
      {crypt !== null && !(self && needsKey(self)) && (
        <KeyFields kind={crypt} value={value} self={self} open={open} onChange={onChange} />
      )}
    </div>
  );
}
const always = () => true;
const SIZE_HINTS = {
  disk: "stor.size.hint.object",
  file: "stor.size.hint.file",
  nas: "stor.size.hint.nas",
  bucket: "stor.size.hint.bucket",
} as const;

interface FieldsProps {
  place: VolumePlace;
  value: VolumeProps;
  /** Поле можно менять */
  open?: (name: string) => boolean;
  onChange: (change: VolumeProps) => void;
}

/** Диск тома. Закрытый диск — тоже в списке, с причиной. */
export function DiskChoice({
  value,
  disks,
  disabled = false,
  onChange,
}: {
  value: string;
  disks: readonly Disk[];
  disabled?: boolean;
  onChange: (disk: string) => void;
}) {
  const t = useT();
  const sizeText = useSizeText();
  // Почему диск занят — через тире, как в старой: «D: · 12 ТБ — уже том этого хранилища»
  const diskLabel = (d: Disk) =>
    [
      [
        d.disk,
        d.sizeBytes !== null && sizeText(d.sizeBytes),
        d.system && t("stor.disk.system"),
        d.removable && t("stor.disk.removable"),
        !d.taken && d.writable && !isEmpty(d) && d.free !== null && t("stor.disk.free", { free: sizeText(d.free) }),
      ]
        .filter(Boolean)
        .join(" · "),
      d.taken
        ? d.taken.by === null
          ? t("stor.disk.mine")
          : t("stor.disk.part", { name: d.taken.by })
        : isEmpty(d)
          ? t("stor.disk.noSize")
          : !d.writable && t("stor.disk.readOnly"),
    ]
      .filter(Boolean)
      .join(" — ");
  return (
    <Choice
      label="stor.disk"
      field="disk"
      value={value}
      disabled={disabled}
      options={disks.map((d) => ({ id: d.disk, label: diskLabel(d), disabled: !isUsable(d) && d.disk !== value }))}
      onChange={onChange}
    />
  );
}

function DiskFields({
  place,
  value,
  disks,
  noPlace,
  unknown,
  refuse,
  open = always,
  onChange,
  children,
}: FieldsProps & {
  disks: Disk[];
  noPlace: boolean;
  unknown: boolean;
  refuse: (dir: string) => string | null;
  /** Что консоль знает о записях на диске: стоит под «Диском» и «Размещением» */
  children: ReactNode;
}) {
  const t = useT();
  const sizeText = useSizeText();
  const picked = disks.find((d) => d.disk === value["disk"]);
  const part = value["mode"] === "part";
  const block = picked ? partBlock(picked) : null;
  return (
    <>
      <DiskChoice
        value={str(value["disk"])}
        disks={disks}
        disabled={!open("disk")}
        onChange={(disk) => onChange({ disk })}
      />
      {!place.object && !noPlace && (
        <Choice
          label="stor.mode"
          field="mode"
          hint={part ? "stor.mode.partHint" : "stor.mode.fileHint"}
          value={part ? "part" : "file"}
          disabled={!open("mode")}
          options={[
            {
              id: "part",
              label: [t("stor.mode.part"), block && t(`stor.part.${block}`)].filter(Boolean).join(" — "),
              disabled: !part && block !== null,
            },
            { id: "file", label: t("stor.mode.file") },
          ]}
          onChange={(mode) => onChange({ mode })}
        />
      )}
      {children}
      {noPlace ? null : part ? (
        <div>
          <label>{t("stor.volume.size")}</label>
          <input disabled readOnly value={sizeText(picked?.sizeBytes ?? value["sizeBytes"])} />
        </div>
      ) : (
        <FolderField
          label="stor.dir"
          field="dir"
          hint={place.object ? "stor.dir.object" : "stor.dir.file"}
          value={str(value["dir"])}
          disabled={!open("dir")}
          source={{ serverId: place.serverId }}
          allowNew
          start={value["disk"] ? `${str(value["disk"])}\\` : ""}
          warn={unknown ? "stor.dir.unknown" : undefined}
          refuse={refuse}
          // Выбрали ту же папку — правки нет, как в старой
          onChange={(dir) => dir !== str(value["dir"]) && onChange({ dir })}
        />
      )}
    </>
  );
}

/** Учётная запись NAS. */
export function NasFields({ value, open = always, onChange }: FieldsProps) {
  return (
    <>
      <Input
        label="stor.nas.login"
        field="login"
        hint="stor.nas.loginHint"
        value={value["login"]}
        disabled={!open("login")}
        onChange={(login) => onChange({ login })}
      />
      <Input
        label="stor.nas.password"
        field="password"
        type="password"
        value={value["password"]}
        disabled={!open("password")}
        onChange={(password) => onChange({ password: password || undefined })}
      />
    </>
  );
}

/** Папка NAS. taken — не брать папку, где уже есть том другого хранилища. */
export function NasPath({
  place,
  value,
  taken,
  hint = "stor.nas.pathHint",
  open = always,
  onChange,
}: FieldsProps & { taken: (path: string) => boolean; hint?: "stor.nas.pathHint" | "stor.nas.foundHint" }) {
  const t = useT();
  const ownerOf = useNasOwner(place);
  return (
    <FolderField
      label="stor.nas.path"
      field="disk"
      hint={hint}
      placeholder={"\\\\nas01\\vms"}
      value={str(value["disk"])}
      disabled={!open("disk")}
      source={{ serverId: place.serverId, nas: { kind: place.kind } }}
      login={{ login: str(value["login"]), password: str(value["password"]) }}
      refuse={(path) => {
        if (path && !isNasPath(path)) return t("stor.nas.format");
        const name = taken(path) ? ownerOf(path) : null;
        return name === null ? null : t("stor.nas.taken", { name });
      }}
      onChange={(disk, { login, password }) =>
        onChange({ disk, ...(login && { login }), ...(password && { password }) })
      }
    />
  );
}

/** Другое хранилище, чей том уже в этой папке NAS. */
export function useNasOwner({ address, domainId, archiveId }: VolumePlace) {
  const { archives, volumes } = useStorages(domainId);
  return (path: string): string | null => {
    const at = address === "nas" ? nasKey(path) : "";
    const other = (v: Unit) => v.parentId !== archiveId && nasKey(v.properties["disk"]) === at;
    const volume = at ? volumes.find(other) : undefined;
    return archives.find((a) => a.uid === volume?.parentId)?.name ?? null;
  };
}
