import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import type { Sort } from "../archiveCameras";

interface SortBy {
  by: Sort;
  desc: boolean;
}
interface Props {
  /** Столбцы после флажка */
  columns: readonly Sort[];
  sort: SortBy;
  onSort: (sort: SortBy) => void;
  /** На странице нечего отмечать */
  empty: boolean;
  /** Отмечена часть страницы */
  some: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
}
export function TableHead({ columns, sort, onSort, empty, some, checked, onCheck }: Props) {
  const t = useT();
  return (
    <thead>
      <tr className="gtbl-h">
        <th className="lan-chk">
          <input
            type="checkbox"
            className="ts-chk"
            ref={(el) => {
              if (el) el.indeterminate = some && !checked;
            }}
            aria-label={t("acam.checkPage")}
            title={t("acam.page")}
            checked={checked}
            disabled={empty}
            onChange={(e) => onCheck(e.target.checked)}
          />
        </th>
        {columns.map((by) => {
          const on = sort.by === by;
          const sortBy = () => onSort({ by, desc: on && !sort.desc });
          return (
            <th
              key={by}
              className={`lan-th lan-th-${by} ${on ? "on" : ""}`}
              aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}
              title={by === "days" ? t("acam.daysHint") : undefined}
              onClick={sortBy}
            >
              <span
                className="gtbl-th-txt"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") sortBy();
                }}
              >
                {t(`acam.col.${by}`)}
                {on && <Icon name={sort.desc ? "arrow-down" : "arrow-up"} size={12} />}
              </span>
            </th>
          );
        })}
        <th />
      </tr>
    </thead>
  );
}
