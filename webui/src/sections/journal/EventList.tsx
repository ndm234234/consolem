import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { Marked } from "../../ui/Marked";
import { terms } from "./conditions";
import { journal, useJournal } from "./state";
import { eventTime, useTime } from "./useTime";
import { levelOf, type Names } from "./words";

/** Уже этого описание уходит на вторую строку. Подробности обычной ширины оставляют списку 850 px (1366) или 770 px (1280): строка одна */
const WIDE = 740;

interface Props {
  items: readonly JournalEvent[];
  names: Names;
  /** Сам список: закрыли подробности — фокус возвращается к нему */
  list: RefObject<HTMLDivElement | null>;
}
export function EventList({ items, names, list }: Props) {
  const t = useT();
  const time = useTime();
  const { event, cursor, conditions } = useJournal((s) => s);
  const [two, setTwo] = useState(false);
  const measure = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const watch = new ResizeObserver(() => {
      setTwo(el.clientWidth < WIDE);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
    };
  }, []);
  // Другая страница или другой отбор — с первой строки
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [list, cursor, conditions]);
  const q = terms(useJournal((s) => [...s.conditions.texts, s.text].join(" ")).split(" "));
  return (
    <div ref={measure} className={two ? "pj-l pj-two" : "pj-l"}>
      <div className="pj-lh" aria-hidden="true">
        <span title={t("log.zone", { z: `${time.timeZone}, ${time.offset}` })}>
          {t("log.time")} <span className="pj-tz">{time.zone}</span>
        </span>
        <span>{t("log.event")}</span>
        <span>{t("log.object")}</span>
        <span>{t("log.user")}</span>
        {!two && <span>{t("log.text2")}</span>}
      </div>
      <div
        ref={list}
        className="pj-ls"
        tabIndex={0}
        role="listbox"
        aria-label={t("log.events")}
        aria-activedescendant={event && items.some((e) => e.id === event) ? `pjR${event}` : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") journal.setState({ event: null });
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          const at = items.findIndex((x) => x.id === event) + (e.key === "ArrowDown" ? 1 : -1);
          const next = items[Math.max(0, Math.min(items.length - 1, at))];
          if (next) journal.setState({ event: next.id });
        }}
      >
        {items.map((e) => (
          <Row key={e.id} event={e} names={names} q={q} on={e.id === event} />
        ))}
        {!items.length && <div className="pj-empty">{t("log.empty")}</div>}
      </div>
    </div>
  );
}

interface RowProps {
  event: JournalEvent;
  names: Names;
  q: string;
  on: boolean;
}
function Row({ event, names, q, on }: RowProps) {
  const time = useTime();
  const reveal = useJournal((s) => s.reveal === event.id);
  const at = eventTime(event);
  const level = levelOf(event);
  const title = names.title(event);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (on) row.current?.scrollIntoView({ block: reveal ? "center" : "nearest" });
  }, [on, reveal]);
  return (
    <div
      ref={row}
      id={`pjR${event.id}`}
      className={["pj-r", `pj-c-${level}`, on && "on", reveal && "acc-flash"].filter(Boolean).join(" ")}
      role="option"
      aria-selected={on}
      onClick={() => {
        journal.setState({ event: event.id, reveal: null });
      }}
    >
      <span className="pj-t" title={time.full(at)}>
        {time.short(at)}
      </span>
      <span className="pj-k" title={`${title} · ${names.level(level)}`}>
        <i className={`pj-dot pj-c-${level}`} />
        <Marked text={title} q={q} />
      </span>
      {event.deviceId ? (
        <span title={names.object(event.deviceId)}>
          <Marked text={names.object(event.deviceId)} q={q} />
        </span>
      ) : (
        <span className="pj-mu">—</span>
      )}
      <span className={names.isSystem(event.actor) ? "pj-mu" : undefined} title={names.actor(event.actor)}>
        <Marked text={names.actor(event.actor)} q={q} />
      </span>
      <span className="pj-x" title={event.text}>
        <Marked text={event.text} q={q} />
      </span>
    </div>
  );
}
