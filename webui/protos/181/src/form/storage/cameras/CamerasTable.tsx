import { compareText } from "../../../core/i18n/compare";
import { useKept } from "../../../core/kept";
import { Fragment, useState, type ReactNode } from "react";
import type { DiscoveryCandidate, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useNav } from "../../../core/nav/nav";
import { Facets, varied } from "../../../tree/contents/Facets";
import { useMark, useSelection } from "../../../tree/selection";
import { filterItems, type Filter as Facet } from "../../../tree/contents/items";
import { Button } from "../../../ui/Button";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { FilterSearch } from "../../../ui/FilterSearch";
import { usePages } from "../../../ui/usePages";
import { byRecorder, columnsOf, sortLines, type Binding, type CameraLine, type Sort } from "../archiveCameras";
import { useRulesOf } from "../useRulesOf";
import { str } from "../volume";
import { CameraRow } from "./CameraRow";
import { FoundRow } from "./FoundRow";
import { NoCameras } from "./NoCameras";
import { RecorderRow } from "./RecorderRow";
import { SelectedCameras } from "./SelectedCameras";
import { TableHead } from "./TableHead";
import { useCameraFacets } from "./useCameraFacets";
import { useCameraTable } from "./useCameraTable";
import "../storage181.css";
import type { Found } from "./useFound";
import { useSaveCameras } from "./useSaveCameras";

type Filter = Binding | "all" | "none";
const FILTERS: readonly Filter[] = ["all", "here", "free", "other", "none"];
type Row = { id: string; line: CameraLine } | { id: string; candidate: DiscoveryCandidate };
interface Props {
  /** Хранилище или сервер */
  place: Unit;
  /** Куда пишут камеры; первое — для новых */
  targets: readonly string[];
  /** Найденное в сети */
  found?: Found;
  /** Рядом с поиском */
  bar?: ReactNode;
}
/** Камеры хранилища или сервера: кто пишет, в каком режиме и сколько хранится. */
export function CamerasTable({ place, targets, found, bar }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const go = useNav((s) => s.go);
  const owner = `${place.uid}:rec`;
  const [filter, setFilter] = useKept<Filter>("lan.chip", "all", owner);
  const [facet, setFacet] = useKept<Facet>("lan.filter", {}, owner);
  const [q, setQ] = useKept("lan.q", "", owner);
  const table = useCameraTable(place, targets, q);
  const [sort, setSort] = useKept<{ by: Sort; desc: boolean }>("lan.sort", { by: "name", desc: false }, owner);
  // Камеры системы отмечаются в общей выборке, как в дереве; найденного в сети в дереве нет — его отметки свои
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const [netChecked, setNetChecked] = useState<ReadonlySet<string>>(new Set());
  const onServer = targets.length > 1 || targets[0] !== place.uid;
  const days = (id: string) => Number(table.archive(id)?.properties["retentionDays"] ?? 0);
  const foundLines = table.lines.filter((line) => {
    const { unit, binding } = line;
    const ip = str(unit.properties["ip"]) || (table.recorder(line)?.ip ?? "");
    const words = ["mac", "vendor", "model"].map((name) => str(unit.properties[name]));
    return (filter === "all" || binding === filter) && matches(q, unit.name, ip, ...words);
  });
  const facetOf = useCameraFacets();
  const scope = foundLines.map((line) => ({ ...facetOf(line), line }));
  const shownLines = onServer ? filterItems(scope, facet).map((s) => s.line) : foundLines;
  const saveCsv = useSaveCameras(place, table, targets);
  const cols = columnsOf(table.alarm);
  const sorted = sortLines(shownLines, sort.by, sort.desc, days, table.alarmText);
  const lines = onServer ? sorted : byRecorder(sorted);
  const candidates = filter === "all" || filter === "none" ? (found?.list ?? []) : [];
  const net = candidates
    .filter((c) => matches(q, c.name, c.ip, c.mac, c.vendor, c.model))
    .toSorted((a, b) => compareText(a.name, b.name, true));
  const rows: Row[] = [
    ...lines.map((line) => ({ id: line.unit.uid, line })),
    ...net.map((candidate) => ({ id: candidate.id, candidate })),
  ];
  const pages = usePages(rows, `lan:${owner}`);
  const rules = useRulesOf(pages.rows.flatMap((r) => ("line" in r ? r.line.unit : [])));
  const free = (r: Row) => "line" in r || !!found?.canPut(r.candidate);
  const ids = (list: readonly Row[]) => list.filter(free).map((r) => r.id);
  const inNet = new Set(found?.list.map((c) => c.id));
  const checked = { has: (id: string) => (inNet.has(id) ? netChecked.has(id) : marked.has(id)) };
  const check = (uids: readonly string[], on: boolean) => {
    const nets = uids.filter((id) => inNet.has(id));
    const units = uids.filter((id) => !inNet.has(id));
    if (units.length) mark(units, on);
    if (!nets.length) return;
    const rest = [...netChecked].filter((id) => !nets.includes(id));
    setNetChecked(new Set(on ? [...rest, ...nets] : rest));
  };
  const checkOf = (uids: readonly string[]) => ({
    checked: uids.length > 0 && uids.every((id) => checked.has(id)),
    onCheck: (on: boolean) => check(uids, on),
  });
  const pick = (value: Filter) => {
    setFilter(value);
    setNetChecked(new Set());
    pages.setPage(1);
  };
  const search = (text: string) => {
    setQ(text);
    setNetChecked(new Set());
    pages.setPage(1);
  };
  const narrow = (value: Facet) => {
    setFacet(value);
    setNetChecked(new Set());
    pages.setPage(1);
  };
  const count = (value: Filter) => {
    const extra = found?.list.length ?? 0;
    if (value === "none") return extra;
    return value === "all" ? table.lines.length + extra : table.lines.filter((l) => l.binding === value).length;
  };

  if (table.error) return <div className="nt err">{problemText(table.error)}</div>;
  if (!table.ready) return <p className="sub">{t("common.loading")}</p>;
  const total = ids(rows);
  const picked = net.filter((c) => checked.has(c.id));
  const columns = cols.length + 2;
  return (
    <>
      {onServer && !table.lines.length && !q && <NoCameras server={place} />}
      <FilterSearch
        value={q}
        placeholder={t("acam.search")}
        onChange={search}
        on={onServer && Object.values(facet).some(Boolean)}
        has={onServer && varied(table.lines.map(facetOf), true)}
        panel={(folded) => (
          <Facets
            folded={folded}
            items={scope}
            shown={shownLines.length}
            filter={facet}
            more={table.more}
            max={4}
            table={{ total: table.lines.length, q: q.trim() }}
            onChange={narrow}
          />
        )}
        actions={
          <>
            {found && (
              <Button
                small
                onClick={() => {
                  setNetChecked(new Set());
                  found.again();
                }}
              >
                {t("acam.refresh")}
              </Button>
            )}
            {bar}
            {onServer && (
              <Button small onClick={() => void saveCsv(sorted)}>
                {t("contents.csv")}
              </Button>
            )}
          </>
        }
      />
      {!onServer && (
        <div className="lan-chips">
          {FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              className={value === filter ? "stchip on" : "stchip"}
              aria-pressed={value === filter}
              onClick={() => pick(value)}
            >
              <span className="stchip-lab">{t(`acam.filter.${value}`)}</span>
              <span className="stchip-cnt">{count(value)}</span>
            </button>
          ))}
        </div>
      )}
      {found?.error && <div className="nt err">{problemText(found.error)}</div>}
      {table.more && <p className="sub">{t("list.notAll")}</p>}
      {total.length > 0 && (
        <SelectedCameras
          table={table}
          selected={lines.filter((l) => checked.has(l.unit.uid))}
          found={picked.length}
          total={total.length}
          onAll={() => check(total, true)}
          onNone={() => check(total, false)}
          onPut={() => {
            found?.put(picked);
            check(
              picked.map((c) => c.id),
              false,
            );
          }}
        />
      )}
      <div className="lan-wrap">
        <table
          className={table.alarm ? "gtbl-cams lan-tbl lan-tbl-rec lan-tbl-alarm" : "gtbl-cams lan-tbl lan-tbl-rec"}
        >
          <TableHead
            columns={cols}
            sort={sort}
            onSort={setSort}
            empty={!ids(pages.rows).length}
            some={ids(pages.rows).some((id) => checked.has(id))}
            {...checkOf(ids(pages.rows))}
          />
          <tbody>
            {pages.rows.map((row, i) => {
              if ("candidate" in row)
                return (
                  found && (
                    <FoundRow
                      key={row.id}
                      candidate={row.candidate}
                      found={found}
                      archive={place.name}
                      columns={columns}
                      {...checkOf([row.id])}
                    />
                  )
                );
              const { line } = row;
              const hub = onServer ? undefined : table.recorder(line);
              const before = pages.rows[i - 1];
              const starts = hub && !(before && "line" in before && table.recorder(before.line)?.uid === hub.uid);
              const mates = starts ? lines.filter((l) => l.unit.parentId === hub.uid) : [];
              return (
                <Fragment key={row.id}>
                  {starts && (
                    <RecorderRow
                      recorder={hub}
                      lines={mates}
                      rest={cols.length - 2}
                      {...checkOf(mates.map((l) => l.unit.uid))}
                    />
                  )}
                  <CameraRow
                    line={line}
                    table={table}
                    onServer={onServer}
                    rules={rules(row.id)}
                    days={days(line.archiveId)}
                    onOpen={() => go({ app: "hw", node: row.id }, { link: true })}
                    {...checkOf([row.id])}
                  />
                </Fragment>
              );
            })}
            {!rows.length && (
              <tr>
                <td className="empty" colSpan={columns}>
                  {filter === "here" && !q ? (
                    <>
                      {t("acam.nobody")} {t("acam.bind")}{" "}
                      <button type="button" className="lk" onClick={() => pick("free")}>
                        {t("acam.seeFree", { n: count("free") })}
                      </button>
                      {" · "}
                      <button type="button" className="lk" onClick={() => pick("other")}>
                        {t("acam.seeOther", { n: count("other") })}
                      </button>
                    </>
                  ) : found?.busy ? (
                    t("acam.searching", { n: found.progress })
                  ) : (
                    t("common.nothing")
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager
        {...pages}
        emptied={table.lines.length > pages.size}
        noun={t(onServer ? "acam.noun.cameras" : "acam.noun.devices", { n: pages.total })}
        end={
          <>
            {found?.busy && <span className="sub">{t("acam.searchingNow", { n: found.progress })}</span>}
            {!onServer && (
              <Button
                small
                disabled={!q.trim() && filter === "all"}
                onClick={() => {
                  pick("all");
                  setQ("");
                }}
              >
                {t("acam.reset")}
              </Button>
            )}
          </>
        }
      />
    </>
  );
}
