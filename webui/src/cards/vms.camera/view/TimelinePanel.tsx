import { useNames } from "../../../form/RefField";
import { fetchUnitArchive } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Player } from "../../../core/video/player";
import { fetchable } from "../../../core/video/spans";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import { RecordCalendar } from "./RecordCalendar";
import type { Range } from "./ticks";
import { useTime } from "../../../form/frame/time";
import { TimelineBar } from "./TimelineBar";
import { WINDOWS, type Timeline, type Window } from "./useTimeline";

const LEGEND = [
  ["tl-s", "view.legend.record"],
  ["tl-s bak", "view.legend.backup"],
  ["tl-s dev", "view.legend.device"],
  ["tl-e", "view.legend.event"],
  ["tl-m", "view.legend.mark"],
] as const;

interface Props {
  unit: Unit;
  player: Player;
  timeline: Timeline;
  onHelp: () => void;
}
/** Шкала времени с управлением над ней. */
export function TimelinePanel({ unit, player, timeline, onHelp }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const { can, feature } = useSystem();
  const { read, spans, unavailable } = timeline;
  const names = useNames(unavailable.map((u) => u.id));
  return (
    <div className="vw-tl">
      <div className="vw-tlh">
        <div className="vw-seg" role="group" aria-label={t("view.window")}>
          {(Object.keys(WINDOWS) as Window[]).map((w) => (
            <button
              key={w}
              type="button"
              className="vw-segb"
              aria-pressed={timeline.window === w}
              onClick={() => timeline.setWindow(w)}
            >
              {t(`view.window.${w}`)}
            </button>
          ))}
        </div>
        {can("getUnitRecordingDays") && <RecordCalendar timeline={timeline} />}
        <label className="vw-src">
          {t("view.source")}{" "}
          <select value={timeline.source} onChange={(e) => timeline.setSource(e.target.value)}>
            <option value="">{t("view.source.all")}</option>
            {timeline.sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <span className="sub">
          {read.isFetching ? t("common.loading") : !read.error && !spans.length && t("view.noRecords")}
        </span>
        <span className="vw-grow" />
        <span className="vw-lgs">
          {LEGEND.map(([cls, label]) => (
            <span key={cls} className="vw-lg">
              <i className={cls} />
              {t(label)}
            </span>
          ))}
        </span>
      </div>
      <TimelineBar player={player} timeline={timeline} onHelp={onHelp} />
      {!timeline.plays && (
        <p className="sub">
          {t(can("createExport") && feature("exportVideo") ? "view.noPlayback.export" : "view.noPlayback")}
        </p>
      )}
      {read.hasNextPage && (
        <button type="button" className="lk" onClick={() => void read.fetchNextPage()}>
          {t("view.more")}
        </button>
      )}
      {read.error && <div className="nt bk-warn">{problemText(read.error)}</div>}
      {unavailable.map(({ what, id, reason }) => (
        <div key={id} className="nt">
          {t(`view.gone.${what}`, { name: names.get(id) ?? id, reason })}
        </div>
      ))}
      <FetchRows unit={unit} rows={fetchable(spans)} />
    </div>
  );
}

/** Минуты, которых нет в основном архиве: привезти. */
function FetchRows({ unit, rows }: { unit: Unit; rows: Range[] }) {
  const t = useT();
  const time = useTime();
  const problemText = useProblemText();
  const { can } = useSystem();
  const { archiveId } = unit.properties;
  if (!can("fetchUnitArchive") || typeof archiveId !== "string") return null;
  const fetchRow = async ({ from, to }: Range) => {
    try {
      const { accepted, refused } = await fetchUnitArchive(unit.uid, {
        archiveId,
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
      });
      const why = [...new Set(refused.map((r) => r.reason))].join(", ");
      toast(
        refused.length
          ? t("view.fetch.refused", { accepted, refused: refused.length, why })
          : t("view.fetch.done", { accepted }),
      );
    } catch (e) {
      toast(problemText(e));
    }
  };
  return rows.map((row) => (
    <div key={row.from} className="ln">
      <div>{t("view.fetch.row", { from: time.short(row.from), to: time.clock(row.to) })}</div>
      <Button small onClick={() => void fetchRow(row)}>
        {t("view.fetch")}
      </Button>
    </div>
  ));
}
