import { useKept } from "../../core/kept";
import { Fragment, useId } from "react";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { useWatchRows } from "../../core/units/Live";
import { useNames } from "../../form/RefField";
import { Button } from "../../ui/Button";
import { Marked } from "../../ui/Marked";
import { Pager } from "../../ui/Pager";
import { FilterSearch } from "../../ui/FilterSearch";
import { usePages } from "../../ui/usePages";
import { MarkBanner } from "../MarkBanner";
import { useMark, useSelection } from "../selection";
import { cellOf, findDevices, GROUPINGS, sortDevices, type DeviceColumn, type GroupBy } from "./columns";
import { Facets, varied } from "./Facets";
import { HeadCell } from "./HeadCell";
import { filterItems, type Filter, type Item, type State } from "./items";
import { MarkBox } from "./MarkBox";
import { SelectedBar } from "./SelectedBar";
import { useCameraFacts } from "./useCameraFacts";
import { useSaveTable } from "./useSaveTable";
import { useWidths } from "./useWidths";

const CLASS: Partial<Record<DeviceColumn, string>> = { short: "id", kindName: "type", codec: "stream" };
const NUMBERS: readonly DeviceColumn[] = ["short", "azimuth", "fps", "ip"];
const FOUND: readonly DeviceColumn[] = ["ip", "vendor", "model"];

interface Props {
  items: readonly Item[];
  columns: readonly DeviceColumn[];
  /** Имя владельца — имя файла CSV */
  name: string;
  /** Камеры этого сервера; без него — устройства домена */
  serverId: string | undefined;
  domainId: string | null;
  more: (() => void) | null;
  busy: boolean;
}
/** Таблица устройств сервера или домена: отбор, группировка, свои столбцы. */
export function DeviceTable({ items, columns, name, serverId, domainId, more, busy }: Props) {
  const t = useT();
  const groupId = useId();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const owner = `${serverId ?? domainId}:cams`;
  const [q, setQ] = useKept("lan.q", "", owner);
  const [filter, setFilter] = useKept<Filter>("lan.filter", {}, owner);
  const [group, setGroup] = useKept<GroupBy>("lan.group", "", owner);
  const [sort, setSort] = useKept<{ by: DeviceColumn; back: boolean }>(
    "lan.sort",
    { by: columns[0] ?? "name", back: false },
    owner,
  );
  const ofServer = serverId !== undefined;
  const [table, widths] = useWidths(ofServer ? "cameras" : "domain", columns, ofServer);
  const facts = useCameraFacts(items, serverId, domainId);
  const save = useSaveTable(name);

  const scope = findDevices(facts.items, q);
  const found = filterItems(scope, filter);
  const sorted = sortDevices(found, (i, c) => cellOf(i, c, (x, col) => (col === "place" ? "" : x.state)), {
    ...sort,
    group,
  });
  const pages = usePages(sorted, `lan:${owner}`);
  const folders = useNames([...new Set(pages.rows.flatMap((i) => i.at ?? []))]);
  const cell = (item: Item, column: DeviceColumn) =>
    cellOf(item, column, (x, c) =>
      c === "state"
        ? t(`tree.status.${x.state as State}`)
        : x.at === null
          ? t("tree.group.nofolder")
          : (folders.get(x.at) ?? ""),
    );
  const label = (c: DeviceColumn) => t(ofServer && c === "name" ? "contents.col.camera" : `contents.col.${c}`);
  const ids = pages.rows.map((i) => i.node.id);
  useWatchRows(ids);
  // Узкая карточка прячет столбцы сервера, пока человек не задал ширину сам
  const cls = ["gtbl-cams lan-tbl", ofServer && "lan-tbl-cams", (widths.own || !ofServer) && "lan-tbl-user"]
    .filter(Boolean)
    .join(" ");
  const restart = <T,>(set: (v: T) => void) => {
    return (v: T) => {
      set(v);
      pages.setPage(1);
    };
  };
  const open = (id: string) => go({ ...place, app: "hw", node: id, tab: "gen" }, { link: true });
  // Папки знаем только у показанных строк
  const saved = columns.filter((c) => c !== "place");
  const groupText = (item: Item) => (group && cell(item, group)) || t("contents.noValue");
  const value = (item: Item, c: DeviceColumn) => {
    const said = cell(item, c);
    if (c === "name")
      return (
        <span className="lan-name">
          <Marked text={said} q={q} />
        </span>
      );
    if (c === "state") return <span className={item.state === "run" ? "bd" : "bd off"}>{said}</span>;
    if (!said) return <span className="lan-na">{facts.busy && ["codec", "fps", "res"].includes(c) ? "…" : "—"}</span>;
    return FOUND.includes(c) ? <Marked text={said} q={q} /> : said;
  };
  return (
    <>
      <FilterSearch
        value={q}
        placeholder={t("contents.findDevice")}
        onChange={restart(setQ)}
        on={Object.values(filter).some(Boolean)}
        has={varied(facts.items, true)}
        panel={(folded) => (
          <Facets
            folded={folded}
            items={scope}
            shown={found.length}
            filter={filter}
            more={more !== null}
            max={4}
            table={{ total: items.length, q: q.trim() }}
            onChange={restart(setFilter)}
          />
        )}
        actions={
          <>
            <label className="lan-grp-l" htmlFor={groupId}>
              <span>{t("contents.group")}</span>
              <select id={groupId} value={group} onChange={(e) => restart(setGroup)(e.target.value as GroupBy)}>
                <option value="">{t("contents.noGroup")}</option>
                {GROUPINGS.filter((c) => columns.includes(c)).map((c) => (
                  <option key={c} value={c}>
                    {t(`contents.col.${c}`)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              small
              disabled={facts.busy}
              title={facts.busy ? t("contents.streamsBusy") : undefined}
              onClick={() =>
                save(
                  saved.map(label),
                  sorted.map((i) => saved.map((c) => cell(i, c))),
                )
              }
            >
              {t("contents.csv")}
            </Button>
          </>
        }
      />
      {!ofServer && (
        <>
          <SelectedBar selected={items.filter((i) => marked.has(i.node.id))} of="units" />
          <MarkBanner page={ids} all={sorted.map((i) => i.node.id)} />
        </>
      )}
      <div className="lan-wrap">
        <table
          ref={table}
          className={cls}
          style={widths.style ?? (ofServer ? undefined : { minWidth: 110 * columns.length })}
        >
          <thead>
            <tr className="gtbl-h">
              <th className="lan-chk">
                <MarkBox ids={ids} label={t("tree.markPage")} />
              </th>
              {columns.map((c) => (
                <HeadCell
                  key={c}
                  column={c}
                  label={label(c)}
                  sort={sort.by === c ? (sort.back ? "down" : "up") : null}
                  widths={widths}
                  className={`lan-th-${CLASS[c] ?? c}`}
                  onSort={() => setSort({ by: c, back: sort.by === c && !sort.back })}
                />
              ))}
              {ofServer && <th />}
            </tr>
          </thead>
          <tbody>
            {pages.rows.map((item, i) => {
              const { id, name: title } = item.node;
              const before = pages.rows[i - 1];
              return (
                <Fragment key={id}>
                  {group && (!before || groupText(before) !== groupText(item)) && (
                    <tr className="lan-grp">
                      <td colSpan={columns.length + (ofServer ? 2 : 1)}>
                        <b>{groupText(item)}</b> · {sorted.filter((x) => groupText(x) === groupText(item)).length}
                      </td>
                    </tr>
                  )}
                  <tr
                    className={marked.has(id) ? "gtbl-r lan-r ts-on" : "gtbl-r lan-r"}
                    data-unit={id}
                    onClick={() => open(id)}
                  >
                    <td className="lan-chk" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="ts-chk"
                        aria-label={t("tree.markOne", { name: title })}
                        checked={marked.has(id)}
                        onChange={() => mark([id], !marked.has(id))}
                      />
                    </td>
                    {columns.map((c) => (
                      <td
                        key={c}
                        className={c === "name" ? "lan-c-name" : NUMBERS.includes(c) ? "lan-numc" : undefined}
                      >
                        {value(item, c)}
                      </td>
                    ))}
                    {ofServer && <td className="lan-act" />}
                  </tr>
                </Fragment>
              );
            })}
            {!found.length && (
              <tr>
                <td className="empty" colSpan={columns.length + (ofServer ? 2 : 1)}>
                  {t("common.nothing")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager
        {...pages}
        emptied={items.length > pages.size}
        noun={ofServer ? t("contents.camerasNoun", { n: found.length }) : undefined}
        end={
          <>
            {facts.busy && <span className="sub">{t("contents.streamsBusy")}</span>}
            {facts.failed && (
              <span className="sub">
                {t("contents.streamsFailed")}{" "}
                <button type="button" className="lk" onClick={facts.retry}>
                  {t("common.retry")}
                </button>
              </span>
            )}
            {widths.own && (
              <Button small onClick={widths.reset}>
                {t("contents.resetWidth")}
              </Button>
            )}
          </>
        }
      >
        {more && (
          <button type="button" className="lk" disabled={busy} onClick={more}>
            {t(busy ? "common.loading" : "contents.readMore")}
          </button>
        )}
      </Pager>
    </>
  );
}
