import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { inputMs, localInput } from "../../../core/zone";
import { createArchiveScan, deleteArchiveScan, listArchiveScans } from "../../../core/api/gen/contract";
import type { ArchiveScanResult } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { useTime } from "../../../form/frame/time";
import { ArchiveField, jobBody, JobFields, KindField, NEW_JOB, useDetectorKinds, type Job } from "./JobFields";
import { scansKey, useJobRequest } from "./useJobs";
import type { Recording } from "./useRecording";
import { Labelled } from "../../../ui/Labelled";

/** Скан архива: детектор один раз проверяет отрезок записи. */
export function Scans({ recording }: { recording: Recording }) {
  const t = useT();
  const time = useTime();
  const kinds = useDetectorKinds();
  const { can } = useSystem();
  const { uid } = recording.unit;
  const { run } = useJobRequest(scansKey(uid));
  const { data } = useQuery({
    queryKey: scansKey(uid),
    queryFn: () => listArchiveScans({ deviceId: uid }),
    // Итог приходит позже, события потока о нём нет
    refetchInterval: (q) => (q.state.data?.items.some((s) => !s.result) ? 5000 : false),
  });
  const result = ({ end, events, covered, asked, why }: ArchiveScanResult) =>
    [
      t(end === "done" ? "rec.scan.done" : "rec.scan.failed", {
        events,
        percent: Math.round((covered / asked) * 100) || 0,
      }),
      why,
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <>
      <p className="sub">{t("rec.scan.note")}</p>
      {!!data?.items.length && (
        <table className="ca-tbl">
          <thead>
            <tr>
              <th>{t("rec.job.detector")}</th>
              <th>{t("rec.scan.period")}</th>
              <th>{t("rec.scan.result")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((scan) => (
              <tr key={scan.id}>
                <td>{kinds.label(scan.detectorKind)}</td>
                <td>
                  {time.time(Date.parse(scan.from))} – {time.time(Date.parse(scan.to))}
                </td>
                <td>{scan.result ? result(scan.result) : t("rec.state.running")}</td>
                <td className="ca-x">
                  {can("deleteArchiveScan") && (
                    <Button small onClick={() => void run(() => deleteArchiveScan(scan.id))}>
                      {t(scan.result ? "rec.scan.remove" : "common.undo")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export function NewScan({ recording }: { recording: Recording }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small onClick={() => setOpen(true)}>
        <Icon name="plus" />
        {t("rec.scan.add")}
      </Button>
      {open && <ScanDialog recording={recording} onClose={() => setOpen(false)} />}
    </>
  );
}

function ScanDialog({ recording, onClose }: { recording: Recording; onClose: () => void }) {
  const t = useT();
  const { uid } = recording.unit;
  const { busy, run } = useJobRequest(scansKey(uid));
  const [job, setJob] = useState<Job>({ ...NEW_JOB, detectorKind: useDetectorKinds().list[0] ?? NEW_JOB.detectorKind });
  const [archiveId, setArchive] = useState(recording.rows[0]?.archiveId ?? "");
  const [from, setFrom] = useState(() => localInput(Date.now() - 3_600_000));
  const [to, setTo] = useState(() => localInput(Date.now()));
  const half = Number.isNaN(inputMs(from)) || Number.isNaN(inputMs(to));
  // Время без миллисекунд
  const iso = (v: string) => new Date(inputMs(v)).toISOString().replace(/\.\d+Z$/, "Z");
  const create = async () => {
    const { detectorKind } = job;
    const done = await run(() =>
      createArchiveScan({ deviceId: uid, archiveId, detectorKind, from: iso(from), to: iso(to), ...jobBody(job) }),
    );
    if (done) onClose();
  };
  return (
    <Dialog
      wide
      title={t("rec.scans")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <span className="tfoot-gap" />
          <Button
            primary
            busy={busy}
            disabled={half}
            title={half ? t("rec.scan.noTime") : undefined}
            onClick={() => void create()}
          >
            {t("rec.scan.run")}
          </Button>
        </>
      }
    >
      <div className="g">
        <ArchiveField recording={recording} label={t("rec.scan.archive")} value={archiveId} onChange={setArchive} />
        <KindField job={job} onChange={(change) => setJob({ ...job, ...change })} />
        <Labelled label={t("view.hold.from")}>
          {(id) => <input id={id} type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />}
        </Labelled>
        <Labelled label={t("view.hold.to")}>
          {(id) => <input id={id} type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />}
        </Labelled>
        <JobFields recording={recording} job={job} onChange={(change) => setJob({ ...job, ...change })} />
      </div>
    </Dialog>
  );
}
