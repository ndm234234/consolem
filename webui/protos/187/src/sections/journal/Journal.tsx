import { useEffect, type ReactNode } from "react";
import { useStore } from "zustand";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { apiStatus } from "../../core/api/status";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { useVariant } from "../../core/variant";
import { SourcesNote } from "../../form/SourcesNote";
import { Icon, type IconName } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { Chips } from "./Chips";
import { START } from "./conditions";
import { EventList } from "./EventList";
import { EventPanel } from "./EventPanel";
import { Filters } from "./Filters";
import { Operations } from "./Operations";
import { Pages } from "./Pages";
import { readEvent, useEvent, useLiveJournal, usePage } from "./queries";
import { journal, refine, useJournal } from "./state";
import { FilterButtons, FilterPanel, FilterToggle, Toolbar, Views } from "./Toolbar";
import { eventTime } from "./useTime";
import { useNames } from "./words";
import "./journal.css";

const HOUR = 3_600_000;

export function Journal() {
  const { can } = useSystem();
  const view = useJournal((s) => s.view);
  useEventLink();
  if (view !== "ops" && can("listJournal")) return <Events />;
  return (
    <>
      <div className="jr-bar jr-ops">
        <Views />
      </div>
      <Operations />
    </>
  );
}

/** Ссылка #log=ev:…: час до события и час после, служебные видны. */
function useEventLink() {
  const problem = useProblemText();
  const place = useNav((s) => s.place);
  useEffect(() => {
    const id = place.event;
    if (!id) return;
    let left = false;
    readEvent(id).then(
      (event) => {
        if (left || !event) return;
        const at = eventTime(event);
        refine(() => ({ ...START, span: { from: at - HOUR, to: at + HOUR }, service: true }), {
          typed: "",
          text: "",
          event: id,
          reveal: id,
        });
      },
      (e: unknown) => {
        toast(problem(e));
      },
    );
    return () => {
      left = true;
    };
  }, [place, problem]);
}

function Events() {
  const t = useT();
  const variant = useVariant();
  const problem = useProblemText();
  const names = useNames();
  const page = usePage();
  const event = useJournal((s) => s.event);
  const filtersOpen = useJournal((s) => s.filtersOpen);
  // Отбор сменился, а чтение ждёт повтора после 503: записи прежнего отбора не показываем (запрос ngp 172800Z)
  const waiting = useStore(apiStatus, (s) => s.waiting !== null) && page.isPlaceholderData;
  const items = (!waiting && page.data?.items) || [];
  const picked = useEvent(event, items);
  // В ленте всегда открыто одно событие: не выбрал человек — первое
  const open = picked ?? (variant === "feed" ? (items[0] ?? null) : null);
  useLiveJournal([...new Set(items.flatMap((e) => e.deviceId ?? []))]);
  if (!page.data || waiting)
    return (
      <div className="pj pj-nohd">
        <p className="pj-mu">{page.error ? problem(page.error) : t(waiting ? "log.waitServer" : "log.reading")}</p>
      </div>
    );
  const pages = <Pages page={page.data} busy={page.isFetching} narrow={variant === "feed"} />;
  const gone = <SourcesNote gone={page.data.unavailable} text="log.unavailable" />;
  if (variant === "left") {
    const listed = open && items.some((e) => e.id === open.id);
    return (
      <div className="pj pj-nohd">
        <Toolbar>
          <FilterToggle />
          <Chips names={names} brief={filtersOpen} />
        </Toolbar>
        {gone}
        <div className={filtersOpen ? "jr-body jr-left" : "jr-body"}>
          {filtersOpen && <Filters />}
          <div className="pj-main">
            {open && !listed && (
              <div className="pj-side jr-out">
                <EventPanel key={open.id} event={open} look="page" tools={<Close />} />
              </div>
            )}
            <div className="pj-listbox">
              <EventList items={items} names={names} detail={open && <EventPanel event={open} look="row" />} />
            </div>
            {pages}
          </div>
        </div>
      </div>
    );
  }
  if (variant === "feed")
    return (
      <div className="pj pj-nohd">
        <Toolbar>
          <FilterPanel />
          <Chips names={names} />
        </Toolbar>
        {gone}
        <div className="jr-body jr-feeds">
          <div className="pj-main">
            <div className="pj-listbox">
              <EventList items={items} names={names} feed current={open?.id ?? null} />
            </div>
            {pages}
          </div>
          <aside className="pj-side" aria-label={t("log.details")}>
            {open && <EventPanel key={open.id} event={open} look="page" tools={<Steps items={items} id={open.id} />} />}
          </aside>
        </div>
      </div>
    );
  return (
    <div className="pj pj-nohd">
      <Toolbar line>
        <FilterButtons />
        <Chips names={names} brief />
      </Toolbar>
      {gone}
      <div className={open ? "jr-body jr-open" : "jr-body"}>
        <div className="pj-main">
          <div className="pj-listbox">
            <EventList items={items} names={names} />
          </div>
          {pages}
        </div>
        {open && (
          <aside className="pj-side" aria-label={t("log.details")}>
            <EventPanel
              key={open.id}
              event={open}
              look="side"
              tools={
                <Steps items={items} id={open.id}>
                  <Close />
                </Steps>
              }
            />
          </aside>
        )}
      </div>
    </div>
  );
}

/** Соседние события списка — из шапки подробностей. */
function Steps({ items, id, children }: { items: readonly JournalEvent[]; id: string; children?: ReactNode }) {
  const at = items.findIndex((e) => e.id === id);
  return (
    <span className="jr-tools">
      <Tool icon="chevron-up" label="log.newer" to={items[at - 1]?.id} />
      <Tool icon="chevron-down" label="log.older" to={at < 0 ? undefined : items[at + 1]?.id} />
      {children}
    </span>
  );
}
const Close = () => <Tool icon="x" label="log.close" to={null} />;
function Tool({ icon, label, to }: { icon: IconName; label: MessageKey; to: string | null | undefined }) {
  const t = useT();
  return (
    <button
      type="button"
      className="pja-clr"
      title={t(label)}
      aria-label={t(label)}
      disabled={to === undefined}
      onClick={() => {
        journal.setState({ event: to ?? null, reveal: null });
      }}
    >
      <Icon name={icon} />
    </button>
  );
}
