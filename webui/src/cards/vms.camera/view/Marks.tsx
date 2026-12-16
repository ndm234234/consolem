import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createUnitBookmark } from "../../../core/api/gen/contract";
import type { Bookmark, Unit } from "../../../core/api/gen/contract.schemas";
import { useOpenOrder } from "../../../form/export/useOpenOrder";
import { useReference } from "../../../form/export/useOrder";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Player } from "../../../core/video/player";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import { useTime } from "../../../form/frame/time";
import type { Timeline } from "./useTimeline";

const PAD_SEC = 30;

/** Отметки периода и новая отметка: момент или отрезок. */
export function Marks({ unit, player, timeline }: { unit: Unit; player: Player; timeline: Timeline }) {
  const t = useT();
  const time = useTime();
  const { can, feature } = useSystem();
  const { data, error } = timeline.marks;
  const openOrder = useOpenOrder();
  const pad = (useReference().data?.limits.bookmarkPadSec ?? PAD_SEC) * 1000;
  // Отрезок — его границы, момент — немного до и после
  const exportMark = ({ id, occurred, type, to, note }: Bookmark) => {
    const at = Date.parse(occurred);
    void openOrder({
      cameras: [{ uid: unit.uid }],
      periods: [type === "span" && to ? { from: at, to: Date.parse(to) } : { from: at - pad, to: at + pad }],
      bookmarkId: id,
      comment: note,
      origin: t("view.origin.mark", { note, at: time.short(at) }),
    });
  };
  return (
    <>
      {data?.items.length ? (
        <ul className="tl-ev">
          {data.items.map((m) => {
            const at = Date.parse(m.occurred);
            const till = m.type === "span" && m.to ? `–${time.clock(Date.parse(m.to))}` : "";
            return (
              <li key={m.id}>
                <button type="button" className="lk tl-go" onClick={() => timeline.go(at)}>
                  <span className="sub">
                    {time.short(at)}
                    {till}
                  </span>{" "}
                  {m.note} <span className="sub">{m.by}</span>
                </button>{" "}
                {can("createExport") && feature("exportVideo") && (
                  <button type="button" className="lk" onClick={() => exportMark(m)}>
                    {t("rail.export")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="sub">{t(error ? "view.marks.denied" : "view.marks.empty")}</p>
      )}
      {can("createUnitBookmark") && !error && <NewMark unit={unit} player={player} />}
    </>
  );
}

function NewMark({ unit, player }: { unit: Unit; player: Player }) {
  const t = useT();
  const problemText = useProblemText();
  const client = useQueryClient();
  const [note, setNote] = useState("");
  const [type, setType] = useState<"moment" | "span">("moment");
  const [seconds, setSeconds] = useState("30");
  const add = async () => {
    if (!note.trim()) {
      toast(t("view.mark.needNote"));
      return;
    }
    // В живом отрезок кончается сейчас, в записи — начинается с момента на экране
    const { head } = player.store.getState();
    const length = Math.max(1, Number(seconds) || 30) * 1000;
    const start = head ?? player.moment - length;
    const iso = (ms: number) => new Date(ms).toISOString();
    try {
      await createUnitBookmark(unit.uid, {
        note: note.trim(),
        ...(type === "span"
          ? { type, occurred: iso(start), to: iso(start + length) }
          : head !== null && { occurred: iso(head) }),
      });
      setNote("");
      void client.invalidateQueries({ queryKey: ["bookmarks", unit.uid] });
    } catch (e) {
      toast(problemText(e));
    }
  };
  return (
    <div className="live-row">
      <input
        autoFocus
        maxLength={500}
        placeholder={t("view.mark.hint")}
        aria-label={t("view.note")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void add();
        }}
      />
      <select
        aria-label={t("view.mark.type")}
        value={type}
        onChange={(e) => setType(e.target.value === "span" ? "span" : "moment")}
      >
        <option value="moment">{t("view.mark.moment")}</option>
        <option value="span">{t("view.mark.span")}</option>
      </select>
      {type === "span" && (
        <label>
          {t("view.mark.length")}{" "}
          <input
            type="number"
            min={1}
            style={{ width: 80 }}
            value={seconds}
            onChange={(e) => setSeconds(e.target.value)}
          />
        </label>
      )}
      <Button small onClick={() => void add()}>
        {t("view.mark.add")}
      </Button>
    </div>
  );
}
