import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  createArchiveWatch,
  deleteArchiveWatch,
  listArchiveWatches,
  patchArchiveWatch,
} from "../../../core/api/gen/contract";
import type { ArchiveWatch } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Switch } from "../../../form/Field";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { useDuration } from "../useDuration";
import { useTime } from "../../../form/frame/time";
import { ArchiveField, jobBody, JobFields, KindField, NEW_JOB, useDetectorKinds, type Job } from "./JobFields";
import { useJobRequest, watchesKey } from "./useJobs";
import type { Recording } from "./useRecording";
import { Labelled } from "../../../ui/Labelled";

/** Обход архива устройства: детектор всё время проверяет карту памяти. */
export function Watches({ recording }: { recording: Recording }) {
  const t = useT();
  const { uid } = recording.unit;
  const { data } = useQuery({
    queryKey: watchesKey(uid),
    queryFn: () => listArchiveWatches({ deviceId: uid }),
  });
  return (
    <>
      <p className="sub">{t("rec.watch.note")}</p>
      {!!data?.items.length && (
        <table className="ca-tbl">
          <thead>
            <tr>
              <th>{t("rec.job.detector")}</th>
              <th>{t("rec.watch.through")}</th>
              <th>{t("rec.watch.keeps")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((w) => (
              <WatchRow key={w.id} recording={recording} watch={w} />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function WatchRow({ recording, watch }: { recording: Recording; watch: ArchiveWatch }) {
  const t = useT();
  const time = useTime();
  const duration = useDuration();
  const kinds = useDetectorKinds();
  const { can } = useSystem();
  const { run } = useJobRequest(watchesKey(watch.deviceId));
  const [editing, setEditing] = useState(false);
  const [asked, setAsked] = useState(false);
  const name = kinds.label(watch.detectorKind);
  return (
    <tr>
      <td id={watch.id}>{name}</td>
      <td>
        {watch.through ? time.time(Date.parse(watch.through)) : "—"}
        {watch.overrunSec > 0 && (
          <div className="bk-hint">{t("rec.watch.overrun", { time: duration(watch.overrunSec) })}</div>
        )}
      </td>
      <td>
        {t(`rec.watch.keep.${watch.keep}`)}
        {watch.archiveId && <div className="bk-hint">{recording.archiveName(watch.archiveId)}</div>}
      </td>
      <td className="ca-x">
        {can("patchArchiveWatch") && (
          <>
            <Switch
              on={watch.enabled}
              labelId={watch.id}
              onChange={() =>
                void run(() => patchArchiveWatch(watch.id, { enabled: !watch.enabled }, ifMatch(watch.version)))
              }
            />{" "}
            <Button small onClick={() => setEditing(true)}>
              {t("sections.edit")}
            </Button>{" "}
          </>
        )}
        {can("deleteArchiveWatch") && (
          <Button small onClick={() => setAsked(true)}>
            {t("rec.watch.remove")}
          </Button>
        )}
        {editing && <WatchDialog recording={recording} watch={watch} onClose={() => setEditing(false)} />}
        {asked && (
          <Confirm
            title={t("rec.watch.removeTitle")}
            action={t("rec.watch.remove")}
            danger
            onConfirm={() => void run(() => deleteArchiveWatch(watch.id, ifMatch(watch.version)))}
            onClose={() => setAsked(false)}
          >
            <p>{t("rec.watch.removeText", { name })}</p>
            <p className="sub">{t("rec.watch.removeNote")}</p>
          </Confirm>
        )}
      </td>
    </tr>
  );
}

export function NewWatch({ recording }: { recording: Recording }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small onClick={() => setOpen(true)}>
        <Icon name="plus" />
        {t("rec.watch.add")}
      </Button>
      {open && <WatchDialog recording={recording} onClose={() => setOpen(false)} />}
    </>
  );
}

const SECONDS = ["preSec", "postSec", "joinSec"] as const;
const MAX_SECONDS = 600;
type Fields = Job & Pick<ArchiveWatch, "start" | "keep" | "preSec" | "postSec" | "joinSec"> & { archiveId: string };

function WatchDialog({
  recording,
  watch,
  onClose,
}: {
  recording: Recording;
  watch?: ArchiveWatch;
  onClose: () => void;
}) {
  const t = useT();
  const kinds = useDetectorKinds();
  const { uid } = recording.unit;
  const { busy, run } = useJobRequest(watchesKey(uid));
  const [job, setJob] = useState<Fields>({
    ...NEW_JOB,
    detectorKind: kinds.list[0] ?? NEW_JOB.detectorKind,
    start: "now",
    keep: "none",
    preSec: 5,
    postSec: 5,
    joinSec: 30,
    ...watch,
    mask: watch?.mask ?? null,
    archiveId: watch?.archiveId ?? recording.rows[0]?.archiveId ?? "",
  });
  const set = (change: Partial<Fields>) => setJob({ ...job, ...change });
  const save = async () => {
    const { start, keep, preSec, postSec, joinSec } = job;
    const archiveId = keep === "hits" ? job.archiveId : null;
    const body = { start, keep, archiveId, preSec, postSec, joinSec, ...jobBody(job) };
    const done = await run(() =>
      watch
        ? patchArchiveWatch(watch.id, body, ifMatch(watch.version))
        : createArchiveWatch({ deviceId: uid, detectorKind: job.detectorKind, ...body }),
    );
    if (done) onClose();
  };
  return (
    <Dialog
      wide
      title={t("rec.watches")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <span className="tfoot-gap" />
          <Button primary busy={busy} onClick={() => void save()}>
            {t(watch ? "rec.save" : "rec.watch.create")}
          </Button>
        </>
      }
    >
      <div className="g">
        {watch ? (
          <Labelled label={t("rec.job.kind")}>
            {(id) => <input id={id} disabled value={kinds.label(watch.detectorKind)} />}
          </Labelled>
        ) : (
          <KindField job={job} onChange={set} />
        )}
        <Labelled label={t("rec.watch.start")}>
          {(id) => (
            <select
              id={id}
              value={job.start}
              onChange={(e) => set({ start: e.target.value === "earliest" ? "earliest" : "now" })}
            >
              <option value="now">{t("rec.watch.start.now")}</option>
              <option value="earliest">{t("rec.watch.start.earliest")}</option>
            </select>
          )}
        </Labelled>
        <Labelled label={t("rec.watch.keep")}>
          {(id) => (
            <select
              id={id}
              value={job.keep}
              onChange={(e) => set({ keep: e.target.value === "hits" ? "hits" : "none" })}
            >
              <option value="none">{t("rec.watch.keep.none")}</option>
              <option value="hits">{t("rec.watch.keep.hits")}</option>
            </select>
          )}
        </Labelled>
        {job.keep === "hits" && (
          <ArchiveField
            recording={recording}
            label={t("rec.watch.archive")}
            value={job.archiveId}
            onChange={(archiveId) => set({ archiveId })}
          />
        )}
        {SECONDS.map((name) => (
          <Labelled key={name} label={t(`rec.watch.${name}`)}>
            {(id) => (
              <input
                id={id}
                type="number"
                min={0}
                max={MAX_SECONDS}
                value={job[name]}
                onChange={(e) => set({ [name]: Math.max(0, Math.min(MAX_SECONDS, Number(e.target.value) || 0)) })}
              />
            )}
          </Labelled>
        ))}
        <JobFields recording={recording} job={job} onChange={set} />
      </div>
    </Dialog>
  );
}
