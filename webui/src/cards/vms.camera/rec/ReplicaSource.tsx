import { useState } from "react";
import { inputMs, localInput } from "../../../core/zone";
import { runUnitAction } from "../../../core/api/gen/contract";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { Labelled } from "../../../ui/Labelled";
import { toast } from "../../../ui/toasts";
import { EDGE, rowsOf, sourcesOf, type changeRow, type Row } from "./recording";
import type { Recording } from "./useRecording";
import { uuid } from "../../../core/uuid";

interface Props {
  recording: Recording;
  row: Row;
  /** Свойство камеры, которое держит поле строки */
  field: (name: string) => string;
  edit: boolean;
  open: (name: string) => boolean;
  onChange: (change: Parameters<typeof changeRow>[2]) => void;
}
/** Строка «Репликация»: откуда и когда забирать записи. */
export function ReplicaSource({ recording, row, field, edit, open, onChange }: Props) {
  const t = useT();
  const { can, kinds } = useSystem();
  const [pulling, setPulling] = useState(false);
  const { rows, context, unit, archiveName } = recording;
  const source = row.replicaFrom ?? EDGE;
  const all = sourcesOf(rows, row, context);
  const gone = source !== EDGE && !all.includes(source);
  const name = (id: string) => (id === EDGE ? t("cam.edge") : archiveName(id));
  const was = rowsOf(unit.properties, unit).find((r) => r.archiveId === row.archiveId);
  const changed = was?.recordMode === "replica" && !was.replicaOnDemand !== !row.replicaOnDemand;
  const target = recording.archive(row.archiveId);
  const canPull =
    can("runUnitAction") && kinds.get(target?.kind ?? "")?.actions?.some((a) => a.id === "replicateFrom") === true;
  return (
    <>
      <Labelled className="ca-src" label={t("rec.from")} field={field("replicaFrom")}>
        {(id) => (
          <select
            id={id}
            disabled={!open("replicaFrom")}
            value={source}
            onChange={(e) => onChange({ replicaFrom: e.target.value || undefined })}
          >
            {gone && <option value={source}>{t("rec.from.gone")}</option>}
            {all.map((from) => (
              <option key={from} value={from}>
                {name(from)}
              </option>
            ))}
          </select>
        )}
      </Labelled>
      {source === EDGE ? (
        <div className="bk-hint">{t("rec.when.edge")}</div>
      ) : (
        <>
          {recording.has(row, "replicaOnDemand") && (
            <Labelled className="ca-src" label={t("rec.when")} field={field("replicaOnDemand")}>
              {(id) => (
                <select
                  id={id}
                  disabled={!open("replicaOnDemand")}
                  value={row.replicaOnDemand ? "demand" : "always"}
                  onChange={(e) => onChange({ replicaOnDemand: e.target.value === "demand" })}
                >
                  <option value="always">{t("rec.when.always")}</option>
                  <option value="demand">{t("rec.when.demand")}</option>
                </select>
              )}
            </Labelled>
          )}
          {row.replicaOnDemand && (
            <>
              <div className="bk-hint">{t("rec.when.hint")}</div>
              {canPull && edit && (
                <Button small onClick={() => setPulling(true)}>
                  {t("rec.pull")}…
                </Button>
              )}
            </>
          )}
          {changed && (
            <div className="nt bk-warn">
              <Icon name="triangle-alert" /> {t("rec.when.warn")}
            </div>
          )}
          {pulling && (
            <PullDialog recording={recording} from={source} to={row.archiveId} onClose={() => setPulling(false)} />
          )}
        </>
      )}
    </>
  );
}

const HOUR = 3_600_000;
interface PullProps {
  recording: Recording;
  from: string;
  to: string;
  onClose: () => void;
}
/** «Забрать период»: разовый забор из другого хранилища камеры. */
function PullDialog({ recording: { unit, archiveName }, from, to, onClose }: PullProps) {
  const t = useT();
  const problemText = useProblemText();
  const [end, setEnd] = useState(() => localInput(Math.floor(Date.now() / HOUR) * HOUR));
  const [start, setStart] = useState(() => localInput(Math.floor(Date.now() / HOUR - 1) * HOUR));
  const [busy, setBusy] = useState(false);
  const bad = !(inputMs(end) > inputMs(start));
  const pull = async () => {
    setBusy(true);
    try {
      const answer = await runUnitAction(to, "replicateFrom", {
        idempotencyKey: uuid(),
        params: {
          sourceId: from,
          cameraIds: [unit.uid],
          from: new Date(inputMs(start)).toISOString(),
          to: new Date(inputMs(end)).toISOString(),
        },
      });
      const { state, reason } = "result" in answer ? (answer.result as { state?: string; reason?: string }) : {};
      if (state !== "failed") toast(t("rec.pull.done"));
      else toast(reason === "no_link" ? t("rec.pull.noLink") : t("rec.pull.failed", { reason: reason ?? "" }));
      onClose();
    } catch (e) {
      toast(problemText(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t("rec.pull")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            primary
            busy={busy}
            disabled={bad}
            title={bad ? t("rec.pull.order") : undefined}
            onClick={() => void pull()}
          >
            {t("rec.pull.do")}
          </Button>
        </>
      }
    >
      <p>{t("rec.pull.text", { from: archiveName(from), to: archiveName(to) })}</p>
      <div className="g">
        <Labelled label={t("view.hold.from")}>
          {(id) => <input id={id} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />}
        </Labelled>
        <Labelled label={t("view.hold.to")}>
          {(id) => <input id={id} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />}
        </Labelled>
      </div>
    </Dialog>
  );
}
