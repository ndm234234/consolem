import { useState } from "react";
import { inputMs, localInput } from "../../../core/zone";
import { createUnitHold } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import type { Timeline } from "./useTimeline";

interface Props {
  unit: Unit;
  timeline: Timeline;
  onClose: () => void;
  onCreated: () => void;
}
/** Новое удержание: сначала — то, что видно на шкале. */
export function HoldDialog({ unit, timeline, onClose, onCreated }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const { center, zoom, now, spans } = timeline;
  const [from, setFrom] = useState(() => localInput(center - zoom / 2));
  const [to, setTo] = useState(() => localInput(Math.min(now, center + zoom / 2)));
  const [note, setNote] = useState("");
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const recordings = [...new Set(spans.map((s) => s.recordingId))];
  const chosen = recordings.filter((id) => !skipped.includes(id));
  // Пустой список значил бы «все записи камеры»
  const none = recordings.length > 0 && !chosen.length;
  const bad = !(inputMs(to) > inputMs(from));
  const create = async () => {
    setBusy(true);
    try {
      await createUnitHold(unit.uid, {
        from: new Date(inputMs(from)).toISOString(),
        to: new Date(inputMs(to)).toISOString(),
        ...(note.trim() && { note: note.trim() }),
        ...(recordings.length && { recordingIds: chosen }),
      });
      onCreated();
      onClose();
    } catch (e) {
      toast(problemText(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t("view.hold.title")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            primary
            busy={busy}
            disabled={bad || none}
            title={bad ? t("view.hold.order") : none ? t("view.hold.needRecording") : undefined}
            onClick={() => void create()}
          >
            {t("view.hold.do")}
          </Button>
        </>
      }
    >
      <div className="g">
        <label>
          {t("view.hold.from")}
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          {t("view.hold.to")}
          <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <label>
        {t("view.note")}
        <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="hold-recs">
        {recordings.map((id) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={!skipped.includes(id)}
              onChange={(e) => setSkipped(e.target.checked ? skipped.filter((x) => x !== id) : [...skipped, id])}
            />{" "}
            {id}
          </label>
        ))}
      </div>
    </Dialog>
  );
}
