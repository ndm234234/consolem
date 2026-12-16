import { memo, useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useStore } from "zustand";
import type { Bookmark, JournalEvent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { isPlaying, type Player } from "../../../core/video/player";
import { spanAt, type Span } from "../../../core/video/spans";
import { DAY, ticksOf, type Range } from "./ticks";
import { useTime } from "../../../form/frame/time";
import { eventMs, type Timeline } from "./useTimeline";

const CLICK_PX = 4;
export const REPEAT_MS = 300;
const YEAR = 365 * DAY;
const percent = (at: number, { from, to }: Range) => ((at - from) / Math.max(to - from, 1)) * 100;
const place = (at: number, range: Range) => ({ insetInlineStart: `${percent(at, range)}%` });
const stretch = (from: number, to: number, range: Range) => ({
  ...place(from, range),
  width: `${percent(to, range) - percent(from, range)}%`,
});

interface Props {
  player: Player;
  timeline: Timeline;
  onHelp: () => void;
}
/** Полоса шкалы: голова стоит в центре, тянут саму шкалу. Время идёт слева направо в любом языке. */
export function TimelineBar({ player, timeline, onHelp }: Props) {
  const lastKey = useRef(0);
  const t = useT();
  const time = useTime();
  const bar = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ x: number; center: number; moved: boolean } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const live = useStore(player.store, (s) => isPlaying(s) && !s.archive);
  const { center, zoom, now, range, spans } = timeline;
  const view: Range = { from: center - zoom / 2, to: center + zoom / 2 };
  const future = percent(now, view);

  const at = (x: number) => {
    const box = bar.current?.getBoundingClientRect();
    return box ? center + ((x - box.left) / box.width - 0.5) * zoom : center;
  };
  const move = (e: PointerEvent) => {
    if (!held) {
      setHover(at(e.clientX));
      return;
    }
    const dx = e.clientX - held.x;
    if (!held.moved && Math.abs(dx) < CLICK_PX) return;
    if (!held.moved) setHeld({ ...held, moved: true });
    const width = bar.current?.clientWidth ?? 1;
    const next = Math.max(Date.now() - YEAR, Math.min(Date.now(), held.center - (dx / width) * zoom));
    timeline.drag(next);
    setHover(next);
  };
  const drop = (e: PointerEvent) => {
    if (!held) return;
    setHeld(null);
    setHover(null);
    timeline.go(held.moved ? center : at(e.clientX));
  };

  // React слушает колесо так, что прокрутку страницы не отменить
  const onWheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault();
    timeline.scale(e.deltaY < 0);
  });
  useEffect(() => {
    const node = bar.current;
    const listener = (e: WheelEvent) => {
      onWheel(e);
    };
    node?.addEventListener("wheel", listener, { passive: false });
    return () => node?.removeEventListener("wheel", listener);
  }, []);

  const spot = hover === null ? 50 : percent(hover, view);
  return (
    <div className="vw-tlw" dir="ltr">
      {hover !== null && (
        <span className="vw-tip" style={{ insetInlineStart: `${Math.max(6, Math.min(94, spot))}%` }}>
          <Tip at={hover} now={now} spans={spans} />
        </span>
      )}
      <div
        ref={bar}
        className={held?.moved ? "tl drag" : "tl"}
        role="slider"
        tabIndex={0}
        aria-label={t("view.tl")}
        aria-valuemin={range.from}
        aria-valuemax={Math.max(now, range.to)}
        aria-valuenow={Math.round(center)}
        aria-valuetext={time.full(center)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld({ x: e.clientX, center, moved: false });
        }}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={() => {
          setHeld(null);
          setHover(null);
          timeline.drag(null);
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const run = barAction(e, player, timeline, onHelp);
          if (!run) return;
          e.preventDefault();
          // Клавишу держат: каждый повтор — новый запрос записи
          if (e.repeat && e.timeStamp - lastKey.current < REPEAT_MS) return;
          lastKey.current = e.timeStamp;
          run();
          // Шкала уехала из-под мыши
          setHover(null);
        }}
      >
        <div className="vw-tks">
          {ticksOf(view.from, view.to).map((tick) => (
            <i key={tick.at} className={tick.label ? "vw-tk mj" : "vw-tk"} style={place(tick.at, view)} />
          ))}
        </div>
        <div className="vw-trk" style={stretch(range.from, range.to, view)}>
          <Track
            from={range.from}
            to={range.to}
            spans={spans}
            events={timeline.events.data?.items}
            marks={timeline.marks.data?.items}
          />
        </div>
        {future < 100 && <div className="vw-fut" style={{ insetInlineStart: `${Math.max(0, future)}%` }} />}
        {hover !== null && !held && <em className="vw-hv" style={{ insetInlineStart: `${spot}%` }} />}
        <em className={live ? "tl-head live" : "tl-head"} />
      </div>
      <div className="vw-ax">
        {ticksOf(view.from, view.to).map(({ at: ms, label }) => {
          const p = percent(ms, view);
          if (!label || p < 3 || p > 97 || Math.abs(ms - now) < zoom * 0.06) return null;
          const say = { day: time.day, time: time.time, seconds: time.clock }[label];
          return (
            <span key={ms} className={label === "day" ? "day" : undefined} style={place(ms, view)}>
              {say(ms)}
            </span>
          );
        })}
        {future >= 0 && future <= 100 && (
          <span className="vw-now" style={{ insetInlineStart: `${Math.max(4, Math.min(96, future))}%` }}>
            {t("view.now")}
          </span>
        )}
      </div>
    </div>
  );
}

interface TrackProps extends Range {
  spans: Span[];
  events: JournalEvent[] | undefined;
  marks: Bookmark[] | undefined;
}
// Отрезков сотни: шкала едет каждую секунду, а они на ней стоят
const Track = memo(function Track({ from, to, spans, events = [], marks = [] }: TrackProps) {
  const range = { from, to };
  return (
    <>
      {spans.map((s) => (
        <i key={s.spanId} className={`tl-s${spanClass(s)}`} style={stretch(s.from, s.to, range)} />
      ))}
      {events.map((e) => (
        <b key={e.id} className="tl-e" style={place(eventMs(e), range)} />
      ))}
      {marks.map((m) => {
        const start = Date.parse(m.occurred);
        return m.type === "span" && m.to ? (
          <b key={m.id} className="tl-m span" style={stretch(start, Date.parse(m.to), range)} />
        ) : (
          <b key={m.id} className="tl-m" style={place(start, range)} />
        );
      })}
    </>
  );
});
const spanClass = (s: Span) => (s.fenced ? " fen" : s.backupOnly ? " bak" : s.source === "device" ? " dev" : "");

function Tip({ at, now, spans }: { at: number; now: number; spans: Span[] }) {
  const t = useT();
  const time = useTime();
  if (Math.abs(at - now) < 1500) return t("view.tip.now");
  if (at > now) return t("view.tip.future");
  const s = spanAt(spans, at);
  if (!s) return `${time.full(at)} · ${t("view.tip.none")}`;
  return [
    time.full(at),
    s.epoch !== undefined && t("view.epoch", { n: s.epoch }),
    s.backupOnly && t("view.tip.backup"),
    s.source === "device" && t("view.tip.device"),
    s.source === "backfill" && t("view.backfill"),
    s.fenced && t("view.tip.fenced"),
  ]
    .filter(Boolean)
    .join(" · ");
}

function barAction(e: KeyboardEvent, player: Player, timeline: Timeline, onHelp: () => void): (() => void) | undefined {
  const keys: Record<string, () => void> = {
    ArrowLeft: () => timeline.go(timeline.moment - 10_000),
    ArrowRight: () => timeline.go(timeline.moment + 10_000),
    PageUp: () => timeline.go(timeline.moment - 60_000),
    PageDown: () => timeline.go(timeline.moment + 60_000),
    Home: () => timeline.go(timeline.range.from),
    End: timeline.goLive,
    Enter: () => player.toggle(),
    " ": () => player.toggle(),
    "?": onHelp,
    "-": () => timeline.scale(false),
    "+": () => timeline.scale(true),
    "=": () => timeline.scale(true),
  };
  return e.ctrlKey || e.metaKey || e.altKey ? undefined : keys[e.key];
}
