import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { useFacets, type EventPage } from "./queries";
import { journal, PAGE_SIZES, refine, setPageSize, useJournal } from "./state";
import { StopReading } from "./StopReading";

/** other — на экране ещё прежний отбор или прежняя страница, новые читаются. */
export function Pages({ page, busy, other }: { page: EventPage; busy: boolean; other: boolean }) {
  const t = useT();
  const intl = useIntl();
  const { cursor, trail, size, conditions } = useJournal((s) => s);
  const facets = useFacets();
  const { levels, service } = conditions;
  const services = levels.length || service ? 0 : (facets?.counts.level.get("service") ?? 0);
  const values = {
    a: intl.formatNumber(page.items.length ? page.offset + 1 : 0),
    b: intl.formatNumber(page.offset + page.items.length),
  };
  const move = (to: string | null, next: readonly (string | null)[]) => {
    // Строки и курсоры на экране — ещё прежней страницы
    if (other) return;
    journal.setState({ cursor: to, trail: next, from: { cursor, trail }, reveal: null });
  };
  const back = trail.length ? (trail.at(-1) ?? null) : page.prev;
  return (
    <div className="pj-pg" role="navigation" aria-label={t("log.pages")} aria-busy={busy}>
      <span className="pj-pg-n" aria-live="polite">
        {facets ? t("log.rowsOf", { ...values, n: intl.formatNumber(facets.total) }) : t("log.rows", values)}
      </span>
      {services > 0 && (
        <span className="pj-mu">
          {t("log.serviceCount", { n: services })}{" "}
          <button type="button" className="lk lk-act" onClick={() => refine((c) => ({ ...c, service: true }))}>
            {t("log.show")}
          </button>
        </span>
      )}
      {service && !levels.length && (
        <button type="button" className="lk lk-act" onClick={() => refine((c) => ({ ...c, service: false }))}>
          {t("log.serviceHide")}
        </button>
      )}
      {busy && other && <StopReading />}
      {page.withheld > 0 && <span className="pj-mu">{t("log.withheld", { n: page.withheld })}</span>}
      <div className="pg-nav">
        <button
          type="button"
          className="pg-b pj-pg-b"
          disabled={!trail.length && page.prev === null}
          onClick={() => {
            move(back, trail.slice(0, -1));
          }}
        >
          <Icon name="chevron-left" />
          <span>{t("common.back")}</span>
        </button>
        <button
          type="button"
          className="pg-b pj-pg-b"
          disabled={page.next === null}
          onClick={() => {
            move(page.next, [...trail, cursor]);
          }}
        >
          <span>{t("head.forward")}</span>
          <Icon name="chevron-right" />
        </button>
      </div>
      <label className="pg-size">
        {t("log.pageSize")}{" "}
        <select
          value={size}
          onChange={(e) => {
            setPageSize(Number(e.target.value));
          }}
        >
          {PAGE_SIZES.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
