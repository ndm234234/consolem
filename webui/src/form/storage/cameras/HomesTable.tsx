import type { DiscoveryCandidate, Unit } from "../../../core/api/gen/contract.schemas";
import { useState } from "react";
import { compareText } from "../../../core/i18n/compare";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useKept } from "../../../core/kept";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { useMark, useSelection } from "../../../tree/selection";
import { useSaveTable } from "../../../tree/contents/useSaveTable";
import { Button } from "../../../ui/Button";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import type { CameraLine } from "../archiveCameras";
import { isFailover } from "../failover";
import { modeName } from "../recording";
import { atHome, homesNow, HOME_SORTS, shownRows, sortHomes, type HomeSort } from "../serverCameras";
import { useRulesOf } from "../useRulesOf";
import { str } from "../volume";
import { FoundRow } from "./FoundRow";
import { HomePicked } from "./HomePicked";
import { HomeRows } from "./HomeRows";
import { NoCameras } from "./NoCameras";
import { HomeHead } from "./HomeHead";
import { useCameraTable } from "./useCameraTable";
import type { Found } from "./useFound";
import "../homes.css";

const ALL = "all";
const OFF = "off";
const OTHER = "other";
const NET = "net";
const LABELS = {
  name: "acam.col.name",
  home: "scam.home",
  mode: "scam.mode",
  ret: "acam.col.ret",
  days: "acam.col.days",
} as const;
type Item = { id: string; line: CameraLine } | { id: string; candidate: DiscoveryCandidate };

interface Props {
  /** Сервер или одно хранилище */
  place: Unit;
  /** Хранилища сервера; у страницы хранилища — оно само */
  archives: readonly Unit[];
  onServer: boolean;
  /** Найденное в сети: только у хранилища */
  found?: Found;
}
/** Куда пишут камеры: у каждой — все её хранилища, режим и срок в каждом. Одна таблица у сервера и у хранилища. */
export function HomesTable({ place, archives, onServer, found }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const { can } = useSystem();
  const go = useNav((s) => s.go);
  const owner = `${place.uid}:home`;
  const [picked, setPicked] = useKept<string>("scam.chip", onServer ? ALL : place.uid, owner);
  const [q, setQ] = useKept("scam.q", "", owner);
  const [sort, setSort] = useKept<{ by: HomeSort; desc: boolean }>("scam.sort", { by: "name", desc: false }, owner);
  const table = useCameraTable(
    place,
    archives.map((a) => a.uid),
    q,
  );
  // Камеры системы отмечаются в общей выборке, как в дереве; найденного в сети в дереве нет — его отметки свои
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const [netMarked, setNetMarked] = useState<ReadonlySet<string>>(new Set());
  const saveTable = useSaveTable(place.name);
  const days = (id: string) => Number(table.archive(id)?.properties["retentionDays"] ?? 0);
  const nameOf = (id: string) => table.archive(id)?.name ?? id;
  const modeText = ({ row }: CameraLine) => (row ? t(modeName(row.recordMode)) : "");

  const all = table.lines.map(atHome).filter((line) => {
    const { name, properties: p } = line.unit;
    const ip = str(p["ip"]) || (table.recorder(line)?.ip ?? "");
    return matches(q, name, ip, ...["mac", "vendor", "model"].map((key) => str(p[key])));
  });
  const net = (found?.list ?? [])
    .filter((c) => matches(q, c.name, c.ip, c.mac, c.vendor, c.model))
    .toSorted((a, b) => compareText(a.name, b.name, true));
  const now = new Map(all.map((l) => [l.unit.uid, homesNow(l.unit)]));
  const fits = (id: string, ids: readonly string[]) =>
    id === ALL ||
    (id === OFF ? !ids.length : id === OTHER ? ids.length > 0 && !ids.includes(place.uid) : ids.includes(id));
  const count = (id: string) => [...now.values()].filter((ids) => fits(id, ids)).length;
  // Свои хранилища видны и пустыми: в новое ещё предстоит перенести камеры. Чужие — только если туда пишут
  const own = new Set(archives.map((a) => a.uid));
  // Выбранное остаётся и тогда, когда поиск не нашёл в нём камер: иначе фильтр молча стал бы «Все»
  const far = [...new Set([...now.values()].flat().concat(table.archive(picked) ? picked : []))].filter(
    (id) => !own.has(id),
  );
  const chips = onServer
    ? [
        { id: ALL, label: t("acam.filter.all"), n: all.length },
        ...[...own, ...far].map((id) => ({ id, label: nameOf(id), n: count(id) })),
        { id: OFF, label: t("scam.offAll"), n: count(OFF) },
      ]
    : [
        { id: place.uid, label: t("acam.filter.here"), n: count(place.uid) },
        { id: OTHER, label: t("acam.filter.other"), n: count(OTHER) },
        { id: OFF, label: t("scam.offAll"), n: count(OFF) },
        ...(found ? [{ id: NET, label: t("acam.filter.none"), n: net.length }] : []),
        { id: ALL, label: t("acam.filter.all"), n: all.length + net.length },
      ];
  const chip = chips.some((c) => c.id === picked) ? picked : ALL;
  const shown = chip === NET ? [] : all.filter(({ unit }) => fits(chip, now.get(unit.uid) ?? []));
  const lines = sortHomes(shown, sort.by, sort.desc, { archive: nameOf, mode: modeText, days });
  const candidates = chip === ALL || chip === NET ? net : [];
  const items: Item[] = [
    ...lines.map((line) => ({ id: line.unit.uid, line })),
    ...candidates.map((candidate) => ({ id: candidate.id, candidate })),
  ];
  const pages = usePages(items, `scam:${owner}`);
  const rules = useRulesOf(pages.rows.flatMap((r) => ("line" in r ? r.line.unit : [])));
  const pick = (id: string) => {
    setPicked(id);
    setNetMarked(new Set());
    pages.setPage(1);
  };
  const idsOf = (list: readonly Item[]) =>
    list.filter((r) => "line" in r || !!found?.canPut(r.candidate)).map((r) => r.id);
  const inNet = new Set(net.map((c) => c.id));
  const isMarked = (id: string) => (inNet.has(id) ? netMarked.has(id) : marked.has(id));
  const check = (ids: readonly string[], on: boolean) => {
    const units = ids.filter((id) => !inNet.has(id));
    const nets = ids.filter((id) => inNet.has(id));
    if (units.length) mark(units, on);
    if (nets.length) setNetMarked(new Set([...[...netMarked].filter((id) => !nets.includes(id)), ...(on ? nets : [])]));
  };
  const onPage = idsOf(pages.rows);
  const total = idsOf(items);
  const netPicked = candidates.filter((c) => netMarked.has(c.id));
  const columns = HOME_SORTS.length + 2;

  if (table.error) return <div className="nt err">{problemText(table.error)}</div>;
  if (!table.ready) return <p className="sub">{t("common.loading")}</p>;
  if (onServer && !table.lines.length && !q)
    return can("startDiscovery") ? <NoCameras server={place} /> : <p className="sub">{t("contents.noCameras")}</p>;
  const noHomes = onServer && !table.lines.some((l) => table.homesFor(l, null).length || l.rows.length);
  const saveCsv = () =>
    saveTable(
      HOME_SORTS.map((by) => t(LABELS[by])),
      // Строка на каждое хранилище камеры, как в таблице
      lines.flatMap((l) => {
        const rows = shownRows(l.rows);
        if (!rows.length) return [[l.unit.name, t("scam.off"), "", "", ""]];
        return rows.map((r) => [
          l.unit.name,
          nameOf(r.archiveId),
          t(modeName(r.recordMode)),
          String(r.retentionDays ?? days(r.archiveId)),
          String(r.now.depthDays ?? ""),
        ]);
      }),
    );
  const empty = () => {
    if (chip === place.uid && !q)
      return (
        <>
          {t("acam.nobody")} {t("acam.bind")}{" "}
          <button type="button" className="lk" onClick={() => pick(OFF)}>
            {t("acam.seeFree", { n: count(OFF) })}
          </button>
          {" · "}
          <button type="button" className="lk" onClick={() => pick(OTHER)}>
            {t("acam.seeOther", { n: count(OTHER) })}
          </button>
        </>
      );
    if (own.has(chip) && !q)
      return (
        <>
          {t("scam.empty")}{" "}
          <button type="button" className="lk" onClick={() => pick(ALL)}>
            {t("scam.showAll")}
          </button>
        </>
      );
    return found?.busy && chip === NET ? t("acam.searching", { n: found.progress }) : t("common.nothing");
  };
  return (
    <div className="srv-box">
      {noHomes && <div className="nt">{t("scam.noHomes")}</div>}
      {!onServer && isFailover(place) && <div className="nt">{t("arc.failover.noCameras")}</div>}
      {!onServer && place.properties["admits"] === false && <div className="nt">{t("arc.closed")}</div>}
      <div className="flt">
        <div className="flt-bar">
          <SearchBox
            value={q}
            placeholder={t("acam.search")}
            onChange={(text) => {
              setQ(text);
              setNetMarked(new Set());
              pages.setPage(1);
            }}
          />
          {found && (
            <Button
              small
              onClick={() => {
                setNetMarked(new Set());
                found.again();
              }}
            >
              {t("acam.refresh")}
            </Button>
          )}
          <Button small onClick={saveCsv}>
            {t("contents.csv")}
          </Button>
        </div>
      </div>
      <div className="lan-chips" role="group" aria-label={t("scam.filter")}>
        {chips.map(({ id, label, n }) => (
          <button
            key={id}
            type="button"
            className={id === chip ? "stchip on" : "stchip"}
            aria-pressed={id === chip}
            onClick={() => pick(id)}
          >
            <span className="stchip-lab">{label}</span>
            <span className="stchip-cnt">{n}</span>
          </button>
        ))}
      </div>
      {found?.error && <div className="nt err">{problemText(found.error)}</div>}
      {table.more && <p className="sub">{t("list.notAll")}</p>}
      <HomePicked
        table={table}
        selected={lines.filter((l) => marked.has(l.unit.uid))}
        scope={onServer ? (table.archive(chip) ? chip : null) : place.uid}
        found={netPicked.length}
        total={total.length}
        onAll={() => check(total, true)}
        onNone={() => check(total, false)}
        onPut={() => {
          found?.put(netPicked);
          setNetMarked(new Set());
        }}
      />
      <div className="lan-wrap">
        <table className="gtbl-cams lan-tbl lan-tbl-rec lan-tbl-srv">
          <HomeHead
            columns={HOME_SORTS.map((by) => ({
              by,
              label: t(LABELS[by]),
              ...(by === "days" && { hint: t("acam.daysHint") }),
            }))}
            sort={sort}
            onSort={setSort}
            empty={!onPage.length}
            some={onPage.some(isMarked)}
            checked={onPage.length > 0 && onPage.every(isMarked)}
            onCheck={(on) => check(onPage, on)}
          />
          {pages.rows.map((item) =>
            "line" in item ? (
              <HomeRows
                key={item.id}
                line={item.line}
                table={table}
                rules={rules(item.id)}
                days={days}
                checked={isMarked(item.id)}
                onCheck={(on) => check([item.id], on)}
                onOpen={() => go({ app: "hw", node: item.id, tab: "rec" }, { link: true })}
              />
            ) : (
              found && (
                <tbody key={item.id}>
                  <FoundRow
                    candidate={item.candidate}
                    found={found}
                    archive={place.name}
                    columns={columns}
                    checked={isMarked(item.id)}
                    onCheck={(on) => check([item.id], on)}
                  />
                </tbody>
              )
            ),
          )}
          {!items.length && (
            <tbody>
              <tr>
                <td className="empty" colSpan={columns}>
                  {empty()}
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
      <Pager
        {...pages}
        emptied={table.lines.length > pages.size}
        noun={t(onServer ? "acam.noun.cameras" : "acam.noun.devices", { n: pages.total })}
        end={found?.busy && <span className="sub">{t("acam.searchingNow", { n: found.progress })}</span>}
      />
    </div>
  );
}
