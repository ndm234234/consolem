import { useEffect, useState } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useNames } from "../RefField";
import { FolderField } from "./FolderField";
import { ChoiceCards } from "./inputs";
import { useSizeText } from "./size";
import { foundName, foundProps, useCanFind, useFound } from "./useFound";
import { useDisksWithRecords, useStorages, useTakenPlaces, useVolumeCrypt, volumesNow } from "./useVolumes";
import { DiskChoice, NasFields, NasPath, useNasOwner, VolumeFields } from "./VolumeFields";
import {
  diskRoot,
  editNew,
  nasProblem,
  newVolume,
  pickDisk,
  str,
  takenBy,
  volumeProblem,
  withCrypt,
  type Disk,
  type FoundVolume,
  type VolumePlace,
  type VolumeProps,
} from "./volume";
import type { VolumeDraft } from "./volumeDraft";
import { uuid } from "../../core/uuid";

/** Том, который получится, и что мешает его взять. */
export function useNewVolume(place: VolumePlace, siblings: readonly VolumeProps[], draft: VolumeDraft) {
  const isNew = draft.source === "new";
  const { disks, searching: searchingDisk } = useDisksWithRecords(place, (all) =>
    isNew ? pickDisk(all, draft.edits)?.disk : undefined,
  );
  const { taken, searching } = useTakenPlaces(place, isNew ? newVolume(place, disks, siblings, draft.edits, []) : null);
  const crypt = useVolumeCrypt(place);
  const value = withCrypt(
    newVolume(place, disks, siblings, draft.edits, taken),
    draft.edits,
    crypt !== null,
    place.encrypted,
  );
  const ownerOf = useNasOwner(place);
  const nas = place.address === "nas" ? { login: "", disk: "", ...draft.edits } : null;
  const { byPath } = useCanFind(place);
  if (isNew) {
    const other = value && takenBy(taken, value);
    const owner = other?.owner ?? ownerOf(str(value?.["disk"]));
    const problem: MessageKey | null =
      volumeProblem(place, value, disks) ??
      (other?.left
        ? "stor.block.left"
        : owner === null
          ? null
          : value?.["mode"] === "file" && other?.properties["mode"] === "file"
            ? "stor.block.fileTaken"
            : "stor.block.nasTaken") ??
      (searching || (searchingDisk && value?.["mode"] === "part") ? "stor.found.searching" : null);
    // Места мало — сколько свободно на каком диске, как под полем размера
    const disk = disks.find((d) => d.disk === value?.["disk"]);
    const room = problem === "stor.block.noRoom" && disk ? { disk: disk.disk, free: disk.free } : null;
    return { value, properties: value, problem, room };
  }
  const problem: MessageKey | null =
    (nas && nasProblem(nas)) ??
    (byPath && !draft.path.trim() ? "stor.block.path" : draft.found ? null : "stor.block.found");
  return { value, properties: draft.found && foundProps(draft.found, nas), problem, room: null };
}

interface Props {
  place: VolumePlace;
  value: VolumeProps | null;
  draft: VolumeDraft;
  onChange: (draft: VolumeDraft) => void;
}
/** Новый том или том с записями. */
export function VolumeForm({ place, value, draft, onChange }: Props) {
  const t = useT();
  const { can, byPath } = useCanFind(place);
  const { disks } = useDisksWithRecords(place, (all) =>
    draft.source === "new" ? pickDisk(all, draft.edits)?.disk : undefined,
  );
  const picked = disks.find((d) => d.disk === value?.["disk"]);
  // Сервер ищет на всех дисках сразу — том с этого диска выбираем сами
  const attach = ({ disk, left = [] }: Disk) =>
    onChange({
      ...draft,
      source: "found",
      path: byPath ? diskRoot(disk) : "",
      found: byPath ? null : (left.find((f) => f.storage === "block") ?? null),
    });
  // Свободный диск есть, но поставить на него том нельзя: причину называет список
  const closed = value === null && disks.some((d) => !d.taken);
  return (
    <>
      {can && (
        <ChoiceCards
          name="volume-source"
          two
          className="an-src"
          value={draft.source}
          options={[
            { id: "new", label: t("stor.new"), about: t("stor.new.about") },
            { id: "found", label: t("stor.found"), about: t("stor.found.about") },
          ]}
          onChange={(source) => onChange({ ...draft, source })}
        />
      )}
      {draft.source === "found" ? (
        <Found place={place} draft={draft} onChange={onChange} />
      ) : value ? (
        <VolumeFields
          place={place}
          value={value}
          onChange={(change) => onChange({ ...draft, edits: editNew(draft.edits, change, value, picked) })}
          onAttach={can ? attach : undefined}
        />
      ) : (
        <>
          {closed && (
            <div className="g" style={{ marginBlockStart: 10 }}>
              <DiskChoice
                value=""
                disks={disks}
                onChange={(disk) => onChange({ ...draft, edits: { ...draft.edits, disk } })}
              />
            </div>
          )}
          <div className="nt err an-found-note">
            {t(closed ? "stor.noDisks.closed" : place.archiveId === null ? "stor.noDisks.new" : "stor.noDisks")}
          </div>
        </>
      )}
    </>
  );
}

function Found({ place, draft, onChange }: Omit<Props, "value">) {
  const t = useT();
  const problemText = useProblemText();
  const { byPath } = useCanFind(place);
  const onNas = place.address === "nas";
  const { volumes } = useStorages(place.domainId);
  // Пароль по буквам — это неверные пароли: NAS закроет учётную запись
  const [typing, setTyping] = useState(false);
  const { ready, searching, error, list, other } = useFound(
    place,
    draft.path,
    draft.edits,
    !typing,
    volumesNow(volumes),
  );
  // Место поиска сменили: выбранного тома там может не быть
  const setNas = (change: VolumeProps) => onChange({ ...draft, found: null, edits: { ...draft.edits, ...change } });
  const inFolder = onNas || byPath;
  return (
    <>
      {onNas && (
        <div
          className="g"
          style={{ marginBlockStart: 10 }}
          onFocus={(e) => setTyping(e.target instanceof HTMLInputElement)}
          onBlur={() => setTyping(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.target.blur();
          }}
        >
          <NasFields place={place} value={draft.edits} onChange={setNas} />
          <NasPath place={place} value={draft.edits} taken={() => false} hint="stor.nas.foundHint" onChange={setNas} />
        </div>
      )}
      {byPath && (
        <div className="g g-1" style={{ marginBlockStart: 10 }}>
          <FolderField
            label="stor.found.path"
            hint="stor.found.pathHint"
            placeholder="D:\Axxon"
            value={draft.path}
            source={{ serverId: place.serverId }}
            onChange={(path) => onChange({ ...draft, found: null, path })}
          />
        </div>
      )}
      {(ready || !byPath) && (
        <div className="an-vol-h">
          {t(inFolder ? "stor.found.inFolder" : "stor.found.onDisks")}
          <span className="sub">
            {[t("stor.volumes.count", { n: list.length }), !onNas && t(place.object ? "stor.object" : "stor.block")]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      )}
      {error ? (
        <div className="nt err">{problemText(error)}</div>
      ) : searching ? (
        <div className="bk-hint">{t("stor.found.searching")}</div>
      ) : !ready ? (
        onNas && <div className="bk-hint">{t("stor.found.nasAsk")}</div>
      ) : list.length ? (
        <FoundList place={place} list={list} draft={draft} onChange={onChange} />
      ) : (
        <div className="nt">{t(inFolder ? "stor.found.noneInFolder" : "stor.found.noneOnDisks")}</div>
      )}
      {other > 0 && (
        <div className="bk-hint">
          {t(`stor.found.other.${inFolder ? "folder" : "disks"}`, {
            n: other,
            type: place.object ? "block" : "object",
          })}{" "}
          {t(place.archiveId === null ? "stor.found.otherPick" : "stor.found.otherNo", {
            type: t(place.object ? "arc.storage.block" : "arc.storage.object"),
          })}
        </div>
      )}
      <div className="nt ok an-found-note">{t("stor.found.note")}</div>
    </>
  );
}

function FoundList({ place, list, draft, onChange }: Omit<Props, "value"> & { list: FoundVolume[] }) {
  const t = useT();
  const intl = useIntl();
  const sizeText = useSizeText();
  const server = useNames(place.serverId === null ? [] : [place.serverId]).get(place.serverId ?? "");
  const day = (at: string) => intl.formatDate(at, { dateStyle: "short" });
  const [name] = useState(uuid);
  const isForeign = (f: FoundVolume) =>
    f.recordsVisible === undefined ? !!server && f.serverName !== server : !f.recordsVisible;
  // Первым выбран том этого сервера: его записи консоль точно покажет
  const first = draft.found ? undefined : (list.find((f) => !isForeign(f)) ?? list[0]);
  useEffect(() => {
    if (first) onChange({ ...draft, found: first });
  }, [draft, first, onChange]);
  return (
    <div className="an-founds">
      {list.map((f) => {
        const label = foundName(f);
        const on = draft.found !== null && foundName(draft.found) === label;
        return (
          <label key={label} className={on ? "an-found on" : "an-found"}>
            <input type="radio" name={name} checked={on} onChange={() => onChange({ ...draft, found: f })} />
            <span>
              <b>{label}</b>
              <small>
                {[
                  t(`stor.found.mode.${f.mode}`),
                  sizeText(f.sizeBytes),
                  t("stor.found.was", { name: f.archiveName }),
                ].join(" · ")}
              </small>
              <small>{t("stor.found.period", { from: day(f.recordsFrom), to: day(f.recordsTo) })}</small>
              {isForeign(f) && <small className="bk-bad">{t("stor.found.foreign", { name: f.serverName })}</small>}
            </span>
          </label>
        );
      })}
    </div>
  );
}
