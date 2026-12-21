import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Facets, varied } from "../../form/Facets";
import { FilterSearch } from "../../ui/FilterSearch";
import type { DetectorListState } from "./useDetectorList";

/** Поиск и фильтр над детекторами; справа — действия. */
export function DetectorSearch({ list, actions }: { list: DetectorListState; actions?: ReactNode }) {
  const t = useT();
  const { rows = [], facets, filter, found, why } = list;
  return (
    <FilterSearch
      value={list.q}
      placeholder={t("det.list.find")}
      onChange={list.setQ}
      on={Object.keys(filter).length > 0}
      has={varied(
        rows.map((r) => r.unit),
        facets,
      )}
      actions={actions}
      panel={(folded) => (
        <Facets
          className=""
          folded={folded}
          always
          max={6}
          list={found.map((r) => r.unit)}
          of={rows.length}
          facets={facets}
          filter={filter}
          onChange={list.setFilter}
          why={why}
        />
      )}
    />
  );
}

/** Списка ещё нет: консоль читает его или не прочитала. */
export function DetectorsUnread({ list: { error, retry } }: { list: DetectorListState }) {
  const t = useT();
  const problemText = useProblemText();
  if (!error) return <p className="sub">{t("common.loading")}</p>;
  return (
    <div className="nt err">
      {problemText(error)}{" "}
      <button type="button" className="lk" onClick={retry}>
        {t("common.retry")}
      </button>
    </div>
  );
}
