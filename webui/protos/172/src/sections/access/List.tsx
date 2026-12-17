import "./lists.css";
import { useKeptQuery } from "../../core/kept";
import { useMemo, type ReactNode } from "react";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { FilterSearch } from "../../ui/FilterSearch";
import { Pager } from "../../ui/Pager";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { usePageHeight } from "../../ui/usePageHeight";
import { usePages } from "../../ui/usePages";
import { RowOrder } from "./rowOrder";

/** Фильтр под воронкой поля поиска. */
export interface ListFilter<T> {
  /** Что-то отобрано */
  on: boolean;
  test: (item: T) => boolean;
  /** folded — одной строкой; found — найденные словами, до фильтра; shown — сколько строк в списке */
  panel: (folded: boolean, found: readonly T[], shown: number) => ReactNode;
  /** Что написать, когда фильтр никого не оставил */
  none: string;
}
interface Props<T> {
  /** Имя списка: его поиск и страницу помнят до перезагрузки */
  name: string;
  items: readonly T[];
  /** По чему искать */
  text: (item: T) => readonly (string | null | undefined)[];
  /** Слова ищут не в одном тексте, а по-своему */
  match?: (item: T, q: string) => boolean;
  filter?: ListFilter<T>;
  /** Короткий ряд отборов под поиском */
  quick?: (found: readonly T[]) => ReactNode;
  /** Свой порядок строк */
  order?: ((a: T, b: T) => number) | undefined;
  /** Уже этого, px, таблица не бывает: в узкой карточке она прокручивается вбок */
  wide?: number;
  placeholder: string;
  /** Что написать, когда списка нет */
  empty: ReactNode;
  /** Строка заголовка. Нет — строки не таблица */
  head?: ((page: readonly T[]) => ReactNode) | undefined;
  row: (item: T) => ReactNode;
  /** Рядом с поиском */
  tools?: ReactNode;
  /** Между поиском и строками: действия над найденным */
  bar?: ((found: readonly T[]) => ReactNode) | undefined;
  className?: string;
  /** Что в списке, словом под число */
  unit?: MessageKey;
  /** Под строками */
  extra?: ReactNode;
  /** Своего поиска нет: ищут снаружи */
  search?: boolean;
}
const idOf = (x: unknown) => (isRecord(x) && typeof x["id"] === "string" ? [x["id"]] : []);

/** Список с поиском и страницами. */
export function List<T>({
  name,
  items,
  text,
  match = (x, words) => matches(words, ...text(x)),
  filter,
  quick,
  order,
  wide,
  placeholder,
  empty,
  head,
  row,
  tools,
  bar,
  className = "acc-tbl",
  unit,
  extra,
  search: searchable = true,
}: Props<T>) {
  const t = useT();
  const [q, setQ] = useKeptQuery(name);
  const worded = q.trim() ? items.filter((x) => match(x, q.trim())) : items;
  const kept = filter ? worded.filter(filter.test) : worded;
  const found = order ? kept.toSorted(order) : kept;
  const pages = usePages(found, name);
  const list = usePageHeight(pages);
  const rows = pages.rows.map(row);
  const keys = JSON.stringify(found.flatMap(idOf));
  const inOrder = useMemo(() => (JSON.parse(keys) as string[]).map((id) => ({ key: id, id })), [keys]);
  const field = {
    value: q,
    placeholder,
    onChange: (next: string) => {
      setQ(next);
      pages.setPage(1);
    },
  };
  const search = searchable && items.length > 0 && <SearchBox {...field} />;
  // Фильтр никого не оставил — действий над найденным нет; слова поиска выбранных не прячут
  const left = !filter || items.some(filter.test);
  const table = head && (
    <table className={className} {...(wide !== undefined && { style: { minWidth: wide } })}>
      <thead>{head(pages.rows)}</thead>
      <tbody>{rows}</tbody>
    </table>
  );
  return (
    <>
      {filter && searchable && items.length > 0 ? (
        <FilterSearch
          {...field}
          on={filter.on}
          panel={(folded) => filter.panel(folded, worded, found.length)}
          actions={tools}
        />
      ) : tools ? (
        <div className="lst-bar">
          {search}
          {tools}
        </div>
      ) : (
        search
      )}
      {/* Пустому списку действия над найденным не нужны, как и поиск */}
      {items.length > 0 && quick?.(worded)}
      {items.length > 0 && left && bar?.(found)}
      {!items.length ? (
        <p className="sub">{empty}</p>
      ) : (
        <div className="pg-rows" ref={list}>
          <RowOrder value={inOrder}>
            {!found.length ? (
              <p className="sub">{filter && !left ? filter.none : t("common.nothing")}</p>
            ) : wide === undefined ? (
              (table ?? rows)
            ) : (
              <div className="acc-wide">{table ?? rows}</div>
            )}
          </RowOrder>
        </div>
      )}
      {extra}
      <Pager {...pages} emptied={items.length > pages.size} noun={unit && t(unit, { n: found.length })} />
    </>
  );
}
