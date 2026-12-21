import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";

export interface Column<S extends string> {
  by: S;
  label: string;
  /** Подсказка */
  hint?: string;
}
interface SortBy<S> {
  by: S;
  desc: boolean;
}
interface Props<S extends string> {
  /** Столбцы после флажка */
  columns: readonly Column<S>[];
  sort: SortBy<S>;
  onSort: (sort: SortBy<S>) => void;
  /** На странице нечего отмечать */
  empty: boolean;
  /** Отмечена часть страницы */
  some: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
}
export function HomeHead<S extends string>({ columns, sort, onSort, empty, some, checked, onCheck }: Props<S>) {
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
        {columns.map(({ by, label, hint }) => {
          const on = sort.by === by;
          const sortBy = () => onSort({ by, desc: on && !sort.desc });
          return (
            <th
              key={by}
              className={`lan-th lan-th-${by} ${on ? "on" : ""}`}
              aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}
              title={hint}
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
                {label}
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
