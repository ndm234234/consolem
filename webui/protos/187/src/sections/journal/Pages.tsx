import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { useFacets, type EventPage } from "./queries";
import { journal, PAGE_SIZES, setPageSize, useJournal } from "./state";

export function Pages({ page, busy }: { page: EventPage; busy: boolean }) {
  const t = useT();
  const intl = useIntl();
  const { trail, size } = useJournal((s) => s);
  const facets = useFacets();
  const values = {
    a: intl.formatNumber(page.items.length ? page.offset + 1 : 0),
    b: intl.formatNumber(page.offset + page.items.length),
  };
  const move = (cursor: string | null, next: readonly (string | null)[]) => {
    journal.setState({ cursor, trail: next, reveal: null });
  };
  const back = trail.length ? (trail.at(-1) ?? null) : page.prev;
  return (
    <div className="pj-pg" role="navigation" aria-label={t("log.pages")} aria-busy={busy}>
      <span className="pj-pg-n" aria-live="polite">
        {facets ? t("log.rowsOf", { ...values, n: intl.formatNumber(facets.total) }) : t("log.rows", values)}
      </span>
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
            move(page.next, [...trail, journal.getState().cursor]);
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
