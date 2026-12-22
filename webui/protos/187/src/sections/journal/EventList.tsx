import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Marked } from "../../ui/Marked";
import { terms, withValue, type Field } from "./conditions";
import { journal, refine, useJournal } from "./state";
import { eventTime, useTime } from "./useTime";
import { levelOf, type Names } from "./words";

/** Уже этого описание уходит на вторую строку */
const WIDE = 860;

export function EventList({ items, names }: { items: readonly JournalEvent[]; names: Names }) {
  const t = useT();
  const time = useTime();
  const { event, cursor, conditions } = useJournal((s) => s);
  const [two, setTwo] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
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
    scroll.current?.scrollTo(0, 0);
  }, [cursor, conditions]);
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
        ref={scroll}
        className="pj-ls"
        tabIndex={0}
        role="listbox"
        aria-label={t("log.events")}
        aria-activedescendant={event && items.some((e) => e.id === event) ? `pjR${event}` : undefined}
        onKeyDown={(e) => {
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

function Row({ event, names, q, on }: { event: JournalEvent; names: Names; q: string; on: boolean }) {
  const t = useT();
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
      <span>
        {event.deviceId ? (
          <Cell field="deviceId" value={event.deviceId} tip={t("log.addObject", { x: names.object(event.deviceId) })}>
            <Marked text={names.object(event.deviceId)} q={q} />
          </Cell>
        ) : (
          <span className="pj-mu">—</span>
        )}
      </span>
      <span>
        <Cell
          field="actor"
          value={event.actor}
          muted={names.isSystem(event.actor)}
          tip={t("log.addUser", { x: names.actor(event.actor) })}
        >
          <Marked text={names.actor(event.actor)} q={q} />
        </Cell>
      </span>
      <span className="pj-x" title={event.text}>
        <Marked text={event.text} q={q} />
      </span>
    </div>
  );
}

interface CellProps {
  field: Field;
  value: string;
  muted?: boolean;
  tip: string;
  children: ReactNode;
}
/** Щелчок добавляет условие. */
function Cell({ field, value, muted = false, tip, children }: CellProps) {
  const { feature } = useSystem();
  if (!feature("journalSearch")) return children;
  return (
    <button
      type="button"
      className={muted ? "pj-cell pj-mu" : "pj-cell"}
      tabIndex={-1}
      title={tip}
      onClick={(e) => {
        e.stopPropagation();
        refine((c) => withValue(c, field, value, "only"));
      }}
    >
      {children}
    </button>
  );
}
