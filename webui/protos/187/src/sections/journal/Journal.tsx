import { useEffect, type ReactNode } from "react";
import { useStore } from "zustand";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { apiStatus } from "../../core/api/status";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { SourcesNote } from "../../form/SourcesNote";
import { Icon, type IconName } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { START } from "./conditions";
import { EventList } from "./EventList";
import { EventPanel } from "./EventPanel";
import { Operations } from "./Operations";
import { Pages } from "./Pages";
import { readEvent, useEvent, useLiveJournal, useNewEvents, usePage } from "./queries";
import { journal, refine, useJournal } from "./state";
import { Split } from "./Split";
import { StopReading } from "./StopReading";
import { Toolbar, Views } from "./Toolbar";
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
  const problem = useProblemText();
  const names = useNames();
  const page = usePage();
  const { event, stopped } = useJournal((s) => s);
  // Отбор сменился, а чтение ждёт повтора после 503: записи прежнего отбора не показываем (запрос ngp 172800Z)
  const waiting = useStore(apiStatus, (s) => s.waiting !== null) && page.isPlaceholderData;
  const items = (!waiting && page.data?.items) || [];
  const open = useEvent(event, items);
  useLiveJournal([...new Set(items.flatMap((e) => e.deviceId ?? []))]);
  useNewEvents(items[0]?.id);
  // Записи прежнего отбора под новыми условиями не показываем
  if (stopped && (!page.data || page.isPlaceholderData))
    return (
      <div className="pj pj-nohd">
        <Toolbar />
        <p className="pj-mu jr-note">
          {t("log.stopped")}{" "}
          <button type="button" className="lk lk-act" onClick={() => journal.setState({ stopped: false })}>
            {t("log.readAgain")}
          </button>
        </p>
      </div>
    );
  if (!page.data || waiting)
    return (
      <div className="pj pj-nohd">
        <p className="pj-mu">
          {page.error ? problem(page.error) : t(waiting ? "log.waitServer" : "log.reading")}{" "}
          {page.isFetching && <StopReading />}
        </p>
      </div>
    );
  return (
    <div className="pj pj-nohd">
      <Toolbar />
      <SourcesNote gone={page.data.unavailable} text="log.unavailable" />
      <Split
        side={
          open && (
            <EventPanel
              key={open.id}
              event={open}
              tools={
                <Steps items={items} id={open.id}>
                  <Close />
                </Steps>
              }
            />
          )
        }
      >
        <div className="pj-main">
          <div className="pj-listbox">
            <EventList items={items} names={names} />
          </div>
          <Pages page={page.data} busy={page.isFetching} other={page.isPlaceholderData} />
        </div>
      </Split>
    </div>
  );
}

/** Соседние события списка — из шапки подробностей. */
function Steps({ items, id, children }: { items: readonly JournalEvent[]; id: string; children: ReactNode }) {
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
