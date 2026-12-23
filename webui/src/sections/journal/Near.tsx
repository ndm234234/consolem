import { useQuery } from "@tanstack/react-query";
import { listJournal } from "../../core/api/gen/contract";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { useObjects, usePage } from "./queries";
import { journal, useJournal } from "./state";
import { eventTime, useTime } from "./useTime";
import { levelOf, useNamesOf } from "./words";

const COUNT = 7;

/** События рядом: у того же объекта или пользователя либо во всём журнале. */
export function Near({ event }: { event: JournalEvent }) {
  const t = useT();
  const time = useTime();
  const all = useJournal((s) => s.nearAll);
  const once = useSystem().feature("journalAuditObjects");
  const listed = usePage().data?.items;
  const { id, deviceId, actor } = event;
  const { data } = useQuery({
    queryKey: ["journal", "near", id, all],
    queryFn: () =>
      listJournal({
        around: id,
        limit: COUNT,
        levelNot: "service",
        ...(once && { hideDetailedRequests: true }),
        ...(all ? {} : deviceId ? { deviceId, deviceMatch: "exact" as const } : { actor }),
      }),
  });
  const names = useNamesOf(useObjects(data?.items.flatMap((e) => e.deviceId ?? []) ?? []));
  return (
    <div className="pj-near">
      <div className="pj-near-h">
        <span>{t("log.near")}</span>
        <span className="pj-seg pj-seg-s" role="group" aria-label={t("log.nearWhat")}>
          {[false, true].map((v) => (
            <button
              key={String(v)}
              type="button"
              className={all === v ? "on" : ""}
              aria-pressed={all === v}
              onClick={() => {
                journal.setState({ nearAll: v });
              }}
            >
              {t(v ? "log.nearAll" : deviceId ? "log.nearObject" : "log.nearUser")}
            </button>
          ))}
        </span>
      </div>
      {!data && <p className="pj-mu">{t("log.nearReading")}</p>}
      {data?.items.map((e) => {
        const object = e.deviceId ? names.object(e.deviceId) : "";
        return (
          <button
            key={e.id}
            type="button"
            className={e.id === id ? "pj-nr on" : "pj-nr"}
            onClick={() => {
              const here = listed?.some((x) => x.id === e.id);
              journal.setState({ event: e.id, reveal: null });
              if (!here) toast(t("log.notListed"));
            }}
          >
            <span className="pj-t">{time.short(eventTime(e))}</span>
            <i className={`pj-dot pj-c-${levelOf(e)}`} />
            <span title={object ? `${names.title(e)} · ${object}` : names.title(e)}>
              {names.title(e)}
              {all && object && <span className="pj-mu"> · {object}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
