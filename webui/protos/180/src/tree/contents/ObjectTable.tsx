import { useKept, useKeptQuery } from "../../core/kept";
import { type MouseEvent, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { nodePlace } from "../../core/nav/usualTab";
import { useWatchRows } from "../../core/units/Live";
import { Button } from "../../ui/Button";
import { Pager } from "../../ui/Pager";
import { FilterSearch } from "../../ui/FilterSearch";
import { usePages } from "../../ui/usePages";
import { MarkBanner } from "../MarkBanner";
import { useMark, useSelection } from "../selection";
import { Facets, varied } from "./Facets";
import { HeadCell } from "./HeadCell";
import { filterItems, modelOf, search, sortItems, type Column, type Filter, type Item, type State } from "./items";
import { MarkBox } from "./MarkBox";
import { ObjectRow } from "./ObjectRow";
import { useRowNotes } from "./useRowNotes";
import { useSaveTable } from "./useSaveTable";
import { useWidths } from "./useWidths";

const COLUMNS: readonly Column[] = ["name", "kindName", "ip", "server", "model", "state"];

interface Props {
  /** Чья таблица */
  uid: string;
  items: readonly Item[];
  /** Имя владельца — имя файла CSV */
  name: string;
  /** Список со вложенными: их папка, "" — весь домен; null — без вложенных */
  nestedIn: string | null;
  more: (() => void) | null;
  busy: boolean;
  /** Справа от поиска; save — кнопка CSV на своём месте */
  tools: (save: ReactNode) => ReactNode;
  /** Над таблицей: что делать с выбранным */
  bar: (selected: readonly Item[]) => ReactNode;
  /** Первая строка таблицы */
  first?: ReactNode;
}
/** Таблица объектов: поиск, отбор, сортировка, выбор, страницы. */
export function ObjectTable({ uid, items, name, nestedIn, more, busy, tools, bar, first }: Props) {
  const t = useT();
  const list = `fld:${uid}`;
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const [q, setQ] = useKeptQuery(list);
  const [filter, setFilter] = useKept<Filter>("fld.filter", {}, uid);
  const [sort, setSort] = useKept<{ by: Column; back: boolean }>("fld.sort", { by: "name", back: false });
  const [current, setCurrent] = useKept<string | null>("fld.current", null, uid);
  const [table, widths] = useWidths("folder", COLUMNS);
  const saveTable = useSaveTable(name);

  const scope = search(items, q);
  const found = sortItems(filterItems(scope, filter), sort.by, sort.back);
  const pages = usePages(found, list);
  const note = useRowNotes(pages.rows, nestedIn);
  const picked = items.filter((i) => marked.has(i.node.id));
  const selected = picked.length ? picked : found.filter((i) => i.node.id === current);
  const real = (list: readonly Item[]) => list.filter((i) => !i.node.group);
  const idsOf = (list: readonly Item[]) => real(list).map((i) => i.node.id);
  const pageIds = idsOf(pages.rows);
  useWatchRows(pageIds);
  const folders = real(items).filter((i) => i.folder).length;
  const devices = items.length - items.filter((i) => i.folder).length;
  const sum = [folders && t("contents.folders", { n: folders }), devices && t("contents.devices", { n: devices })];
  const pick = (id: string, e: MouseEvent | null) => {
    const from = current === null ? -1 : pageIds.indexOf(current);
    const to = pageIds.indexOf(id);
    if (e && to >= 0 && (e.ctrlKey || e.metaKey)) mark([id], !marked.has(id));
    else if (e?.shiftKey && from >= 0 && to >= 0) {
      mark(pageIds.slice(Math.min(from, to), Math.max(from, to) + 1), true);
      return;
    }
    setCurrent(id);
  };
  const save = () =>
    saveTable(
      COLUMNS.map((c) => t(`contents.col.${c}`)),
      found
        .filter((i) => !i.folder)
        .map((i) => [i.node.name, i.kindName, i.ip, i.server, modelOf(i), t(`contents.state.${i.state as State}`)]),
    );
  return (
    <>
      <FilterSearch
        value={q}
        placeholder={t("contents.find")}
        onChange={(v) => {
          setQ(v);
          pages.setPage(1);
        }}
        on={Object.values(filter).some(Boolean)}
        has={varied(real(items))}
        panel={(folded) => (
          <Facets
            folded={folded}
            items={real(scope)}
            shown={real(found).length}
            filter={filter}
            more={more !== null}
            onChange={(f) => {
              setFilter(f);
              setCurrent(null);
              pages.setPage(1);
            }}
          />
        )}
        actions={tools(
          <Button small onClick={save}>
            {t("contents.csv")}
          </Button>,
        )}
      />
      <div className="fl-sum">
        {sum.filter(Boolean).join(" · ") || t("contents.empty")}
        {more && ` · ${t("contents.partly", { n: folders + devices })}`}
      </div>
      {bar(selected)}
      <MarkBanner page={pageIds} all={idsOf(found)} />
      <div className="lan-wrap">
        <table
          ref={table}
          className={`gtbl-cams lan-tbl fl-tbl ${widths.own ? "lan-tbl-user" : ""}`}
          style={widths.style}
        >
          <thead>
            <tr className="gtbl-h">
              <th className="lan-chk">
                <MarkBox ids={pageIds} label={t("tree.markPage")} />
              </th>
              {COLUMNS.map((by) => (
                <HeadCell
                  key={by}
                  column={by}
                  label={t(`contents.col.${by}`)}
                  sort={sort.by === by ? (sort.back ? "down" : "up") : null}
                  widths={widths}
                  onSort={() => setSort({ by, back: sort.by === by && !sort.back })}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {first}
            {pages.rows.map((item) => (
              <ObjectRow
                key={item.node.id}
                item={item}
                note={note(item)}
                current={item.node.id === current}
                marked={marked.has(item.node.id)}
                onMark={() => mark([item.node.id], !marked.has(item.node.id))}
                onPick={(e) => pick(item.node.id, e)}
                // Из содержимого папки — в содержимое подпапки
                onOpen={() =>
                  go({ ...nodePlace(place, item.node.id), ...(item.folder && { tab: "gen" }) }, { link: true })
                }
              />
            ))}
            {!found.length && !first && (
              <tr>
                <td className="empty" colSpan={7}>
                  {t("common.nothing")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager
        {...pages}
        noun={t("contents.objectsNoun", { n: found.length })}
        emptied={items.length > pages.size}
        none={t(more ? "pager.noneRead" : "pager.none")}
        {...(more && {
          shown: (v) =>
            `${t("pager.shown", { ...v, total: `${v.total}+` })} ${t("contents.objectsNoun", { n: found.length })}`,
        })}
        end={
          widths.own && (
            <Button small onClick={widths.reset}>
              {t("contents.resetWidth")}
            </Button>
          )
        }
      >
        {more && (
          <Button small className="fl-more" aria-busy={busy} title={t("contents.readMoreHint")} onClick={more}>
            {t("contents.readMore")}
          </Button>
        )}
      </Pager>
    </>
  );
}
