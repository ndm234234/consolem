import { useEffect, useRef, type ReactNode } from "react";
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
import { readEvent, useEvent, useLiveJournal, useNewEvents, usePage, useReread } from "./queries";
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
  // Записи прежнего отбора под новыми условиями не показываем
  const read = page.isPlaceholderData ? undefined : page.data;
  useNewEvents(read);
  const list = useRef<HTMLDivElement>(null);
  const reread = useReread();
  const again = (onClick: () => void) => (
    <button type="button" className="lk lk-act" onClick={onClick}>
      {t("log.readAgain")}
    </button>
  );
  const close = () => {
    journal.setState({ event: null, reveal: null });
    list.current?.focus();
  };
  let body: ReactNode;
  if (stopped && !read)
    body = (
      <p className="pj-mu jr-note">
        {t("log.stopped")} {again(() => journal.setState({ stopped: false }))}
      </p>
    );
  else if (page.error && !page.data && !page.isFetching)
    body = (
      <p className="pj-mu jr-note" role="alert">
        {problem(page.error)} {again(reread)}
      </p>
    );
  else if (!page.data || waiting)
    body = (
      <p className="pj-mu jr-note">
        {t(waiting ? "log.waitServer" : "log.reading")} {page.isFetching && <StopReading />}
      </p>
    );
  else
    body = (
      <>
        <SourcesNote gone={page.data.unavailable} text="log.unavailable" />
        <Split
          side={
            open && (
              <EventPanel
                event={open}
                tools={
                  <Steps items={items} id={open.id}>
                    <Tool icon="x" label="log.close" onClick={close} />
                  </Steps>
                }
              />
            )
          }
        >
          <div className="pj-main">
            <div className="pj-listbox">
              <EventList items={items} names={names} list={list} />
            </div>
            <Pages page={page.data} busy={page.isFetching} other={page.isPlaceholderData} />
          </div>
        </Split>
      </>
    );
  // Условия стоят на месте и пока журнал читается, и после отказа: их можно сменить
  return (
    <div className="pj pj-nohd">
      <Toolbar />
      {body}
    </div>
  );
}

/** Соседние события списка — из шапки подробностей. */
function Steps({ items, id, children }: { items: readonly JournalEvent[]; id: string; children: ReactNode }) {
  const at = items.findIndex((e) => e.id === id);
  const show = (id: string | undefined) =>
    id === undefined ? undefined : () => journal.setState({ event: id, reveal: null });
  return (
    <span className="jr-tools">
      <Tool icon="chevron-up" label="log.newer" onClick={show(items[at - 1]?.id)} />
      <Tool icon="chevron-down" label="log.older" onClick={at < 0 ? undefined : show(items[at + 1]?.id)} />
      {children}
    </span>
  );
}
interface ToolProps {
  icon: IconName;
  label: MessageKey;
  /** Нет — кнопка закрыта */
  onClick: (() => void) | undefined;
}
function Tool({ icon, label, onClick }: ToolProps) {
  const t = useT();
  return (
    <button
      type="button"
      className="pja-clr"
      title={t(label)}
      aria-label={t(label)}
      disabled={!onClick}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
