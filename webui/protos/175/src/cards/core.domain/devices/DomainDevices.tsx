import type { ReactNode } from "react";
import { compareText } from "../../../core/i18n/compare";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useKept } from "../../../core/kept";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useWatchRows } from "../../../core/units/Live";
import { useNav } from "../../../core/nav/nav";
import { editAdd, openPlan, useAdd } from "../../../form/add/store";
import { useDiscovery } from "../../../form/add/useDiscovery";
import { useFacts } from "../../../form/add/useFacts";
import { useFound } from "../../../form/add/useFound";
import { Facets, fits, varied, type Facet, type Filter } from "../../../form/Facets";
import { MarkBanner } from "../../../tree/MarkBanner";
import { useMark, useSelection } from "../../../tree/selection";
import { Button } from "../../../ui/Button";
import { FilterSearch } from "../../../ui/FilterSearch";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { usePages } from "../../../ui/usePages";
import { AcsTable } from "../../../form/acs/AcsTable";
import { useAcsRows } from "../../../form/acs/useAcsRows";
import { DeviceLine, FoundLine } from "./rows";
import { useDeviceRows, type DeviceRow } from "./useDeviceRows";

const COLUMNS = ["name", "ip", "mac", "vendor", "model", "where"] as const;
type Column = (typeof COLUMNS)[number];
const WIDTH: Partial<Record<Column, string>> = { where: "bind" };

/** Вкладка «Устройства»: всё оборудование домена и то, что нашёл поиск в сети; у системы с СКУД — ещё объекты СКУД. */
export function DomainDevices({ unit }: { unit: Unit }) {
  const { kinds } = useSystem();
  return kinds.has("acfa") ? <WithAcs unit={unit} /> : <Plain unit={unit} lead={null} />;
}

function Plain({ unit, lead }: { unit: Unit; lead: ReactNode }) {
  const { can } = useSystem();
  return can("startDiscovery") ? (
    <WithSearch unit={unit} lead={lead} />
  ) : (
    <Devices unit={unit} search={null} lead={lead} />
  );
}

function WithSearch({ unit, lead }: { unit: Unit; lead: ReactNode }) {
  return <Devices unit={unit} search={useDiscovery(unit.uid, {})} lead={lead} />;
}

type View = "devices" | "acs";
/** Два вида объектов на одной вкладке: переключатель под вкладками, число у каждого вида. */
function WithAcs({ unit }: { unit: Unit }) {
  const t = useT();
  const owner = `${unit.uid}:domain`;
  const [view, setView] = useKept<View>("lan.view", "devices", owner);
  const acs = useAcsRows(unit.uid);
  const devices = useDeviceRows(unit.uid, [], "").rows?.length;
  // Пока число читается, стоит «…»: переключатель не сдвигается
  const count = (n: number | undefined) => String(n ?? "…");
  const lead = (
    <div className="rl-seg acs-view" role="radiogroup" aria-label={t("acs.view")}>
      {(["devices", "acs"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === view}
          className={v === view ? "on" : ""}
          onClick={() => setView(v)}
        >
          {t(v === "devices" ? "acs.view.devicesN" : "acs.view.acsN", {
            n: count(v === "devices" ? devices : acs.rows?.length),
          })}
        </button>
      ))}
    </div>
  );
  return view === "acs" ? (
    <AcsTable rows={acs.rows} owner={owner} lead={lead} failed={acs.error !== null} />
  ) : (
    <Plain unit={unit} lead={lead} />
  );
}

type Search = ReturnType<typeof useDiscovery>;

function Devices({ unit, search, lead }: { unit: Unit; search: Search | null; lead: ReactNode }) {
  const t = useT();
  const problemText = useProblemText();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const picked = useAdd((s) => s.marked);
  const facts = useFacts(unit.uid);
  const found = useFound(facts, search?.data?.candidates ?? [], "");
  const owner = `${unit.uid}:domain`;
  const [q, setQ] = useKept("lan.q", "", owner);
  const { rows, busy, more, partly, asked, error } = useDeviceRows(unit.uid, search?.data?.candidates ?? [], q);
  const [filter, setFilter] = useKept<Filter>("lan.filter", {}, owner);
  const [sort, setSort] = useKept<{ by: Column; down: boolean }>("lan.sort", { by: "name", down: false }, owner);
  const facets = useFacets();
  const list = (rows ?? []).filter((r) => matches(q, r.name, r.ip, r.mac, r.vendor, r.model, r.where));
  const shown = sortRows(
    list.filter((r) => fits(r, facets, filter)),
    sort.by,
    sort.down,
  );
  const pages = usePages(shown, `lan:${owner}`);
  const own = (part: readonly DeviceRow[]) => part.filter((r) => !r.found).map((r) => r.id);
  const pageIds = own(pages.rows);
  const full = pageIds.length > 0 && pageIds.every((id) => marked.has(id));
  const ready = shown.flatMap((r) => (r.found && picked.has(r.found.id) && found.isFree(r.found) ? [r.found] : []));
  const put = (candidates: typeof ready) => {
    found.put(candidates);
    openPlan();
  };
  useWatchRows(pageIds);
  const failed = error && (
    <p className="sub lan-dom-note" role="alert">
      {problemText(error)}{" "}
      <button type="button" className="lk" onClick={() => more?.()}>
        {t("common.retry")}
      </button>
    </p>
  );
  if (!rows)
    return (
      <>
        {lead}
        {failed || <p className="sub lan-dom-note">{t("domain.readingDevices")}</p>}
      </>
    );
  const searching = search?.busy ? Math.round(search.data?.progress ?? 0) : null;
  return (
    <div className="card" id="lanCard">
      <div className="cb">
        {lead}
        <FilterSearch
          value={q}
          placeholder={t("contents.findDevice")}
          onChange={(text) => {
            setQ(text);
            pages.setPage(1);
          }}
          on={Object.keys(filter).length > 0}
          has={varied(rows, facets)}
          panel={(folded) => (
            <Facets
              folded={folded}
              always
              of={rows.length}
              className="lan-scope"
              max={4}
              list={list}
              facets={facets}
              filter={filter}
              more={partly}
              onChange={(f) => {
                setFilter(f["vendor"] === filter["vendor"] ? f : { ...without(f, "model") });
                pages.setPage(1);
              }}
            />
          )}
          actions={
            <>
              {search && (
                <Button small onClick={search.start}>
                  {t("add.refresh")}
                </Button>
              )}
              <Button small primary disabled={!ready.length} onClick={() => put(ready)}>
                {t("domain.toDomainN", { n: ready.length })}
              </Button>
            </>
          }
        />
        <MarkBanner page={pageIds} all={own(shown)} />
        <div className="lan-wrap">
          <table className="gtbl-cams lan-tbl">
            <thead>
              <tr className="gtbl-h">
                <th className="lan-chk">
                  <input
                    type="checkbox"
                    className="ts-chk"
                    checked={full}
                    disabled={!pageIds.length}
                    title={t("tree.allOnPage")}
                    aria-label={t("tree.markPage")}
                    onChange={() => mark(pageIds, !full)}
                  />
                </th>
                {COLUMNS.map((by) => (
                  <th
                    key={by}
                    className={`lan-th lan-th-${WIDTH[by] ?? by} ${sort.by === by ? "on" : ""}`}
                    onClick={() => setSort({ by, down: sort.by === by && !sort.down })}
                  >
                    <span className="gtbl-th-txt">
                      {t(`domain.col.${by}`)}
                      {sort.by === by && <Icon name={sort.down ? "arrow-down" : "arrow-up"} size={12} />}
                    </span>
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {pages.rows.map((row) =>
                row.found ? (
                  <FoundLine
                    key={row.id}
                    span={COLUMNS.length + 2}
                    candidate={row.found}
                    facts={facts}
                    found={found}
                    marked={picked.has(row.id)}
                    onMark={(on) => {
                      const rest = [...picked].filter((id) => id !== row.id);
                      editAdd({ marked: new Set(on ? [...rest, row.id] : rest) });
                    }}
                    onPut={() => row.found && put([row.found])}
                  />
                ) : (
                  <DeviceLine
                    key={row.id}
                    row={row}
                    q={q}
                    marked={marked.has(row.id)}
                    onMark={(on) => mark([row.id], on)}
                    onOpen={() => go({ ...place, app: "hw", node: row.id, tab: "gen" }, { link: true })}
                  />
                ),
              )}
              {!shown.length && (
                <tr>
                  <td className="empty" colSpan={COLUMNS.length + 2}>
                    {busy
                      ? t("domain.readingDevices")
                      : asked === "part"
                        ? t("domain.notFoundYet")
                        : searching === null
                          ? t("common.nothing")
                          : t("domain.searchingNow", { n: searching })}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {failed ||
          (busy && shown.length > 0 ? (
            <p className="sub lan-dom-note" role="status">
              {t("domain.readingDevices")}
            </p>
          ) : (
            partly &&
            !busy && (
              <p className="sub lan-dom-note" role="status">
                {t(NOTE[asked ?? "none"])}{" "}
                {more && (
                  <button type="button" className="lk" onClick={more}>
                    {t(asked ? "domain.searchMore" : "domain.readMore")}
                  </button>
                )}
              </p>
            )
          ))}
        <Pager
          {...pages}
          noun={t("domain.nDevices", { n: pages.total })}
          end={<>{searching !== null && <span className="sub">{t("domain.searching", { n: searching })}</span>}</>}
        />
      </div>
    </div>
  );
}

/** Что прочитано, а что проверил поиск. */
const NOTE = { none: "domain.readPartly", part: "domain.searchedPart", whole: "domain.searchedWhole" } as const;

/** По чему отбирают строки. */
function useFacets(): Facet<DeviceRow>[] {
  const t = useT();
  const same = (value: string) => value;
  return [
    { id: "type", label: t("contents.dim.kind"), of: (r) => r.type, text: same },
    { id: "server", label: t("contents.dim.server"), of: (r) => r.server, text: same },
    { id: "vendor", label: t("contents.dim.vendor"), of: (r) => r.vendor, text: same },
    { id: "model", label: t("contents.dim.model"), of: (r) => r.model, text: same },
    {
      id: "state",
      label: t("contents.dim.state"),
      of: (r) => r.state,
      text: (v) => t(`domain.state.${v as DeviceRow["state"]}`),
    },
    {
      id: "place",
      label: t("domain.dim.place"),
      of: (r) => (r.isServer ? "" : r.place),
      text: (v) => t(`domain.place.${v as DeviceRow["place"]}`),
    },
  ];
}

const without = (filter: Filter, id: string): Filter =>
  Object.fromEntries(Object.entries(filter).filter(([key]) => key !== id));

/** Найденное в сети — после устройств системы. */
function sortRows(rows: readonly DeviceRow[], by: Column, down: boolean): DeviceRow[] {
  const key = (r: DeviceRow) => (by === "where" ? r.place : r[by]);
  return rows.toSorted(
    (a, b) =>
      Number(a.found !== null) - Number(b.found !== null) || compareText(key(a), key(b), true) * (down ? -1 : 1),
  );
}
