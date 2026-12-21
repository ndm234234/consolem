import { compareText } from "../../core/i18n/compare";
import { useKept } from "../../core/kept";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useRef, useState } from "react";
import { useTypeText } from "../../form/detectors/useTypeText";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { childrenQuery } from "../../core/units/queries";
import { Chevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { Pager } from "../../ui/Pager";
import { usePages } from "../../ui/usePages";
import { useWidthStep } from "../../ui/useWidthStep";
import { MarkBox } from "../contents/MarkBox";
import { MarkBanner } from "../MarkBanner";
import { useMark, useSelection } from "../selection";
import { LIST } from "./listPlace";
import type { DetectorRow, DetectorState, ZoneWord } from "./rows";
import "./detectorTable.css";

/** Папка камеры в ячейке: «Входная группа · Главное здание +5». */
export interface FolderCell {
  name: string;
  /** Папка над ней; у верхней — пусто */
  above: string;
  /** Сколько ещё папок у камеры */
  more: number;
  /** Полные пути всех папок камеры */
  paths: readonly string[];
  /** Место в порядке дерева: папки одного здания стоят рядом */
  order: number;
}
/** Строка с тем, что написано в ячейках. */
export interface TableRow extends DetectorRow {
  kind: string;
  place: string;
  model: string;
  builtin: boolean;
  /** null — у объекта сервера зоны нет */
  zone: ZoneWord | null;
  state: DetectorState;
  /** null — камера не лежит в папке. Считаем для строк на экране и для порядка по папке */
  folder: () => FolderCell | null;
}
type Column = "name" | "kind" | "camera" | "folder" | "place" | "zone" | "state";
const CLASS: Record<Column, string> = {
  name: "dl-c-nm",
  kind: "dl-c-k",
  camera: "dl-c-cam",
  folder: "dl-c-fld",
  place: "dl-c-pl",
  zone: "dl-c-z",
  state: "dl-c-st",
};
// Вид выбран: его столбец лишний, а строки отличают камера и её папка
const BY_KIND: Column[] = ["camera", "folder", "name", "place", "zone", "state"];
const ALL: Column[] = ["name", "kind", "camera", "place", "zone", "state"];
// Уже 760 (экран 1024): размещение и зона — в карточке детектора, камера или папка — второй строкой ячейки.
// Уже 940 (экран 1440): вид выбран — зоны нет, иначе имя детектора и камеры обрезаны. «Нет линии» — значком у состояния
const STEPS = [760, 940];
const BY_KIND_NARROW: Column[] = ["camera", "name", "state"];
const ALL_NARROW: Column[] = ["name", "kind", "state"];
const SUB_COLORS = ["#c084fc", "#f59e0b", "#22d3ee", "#f472b6"];

interface Props {
  rows: readonly TableRow[];
  /** Вид выбран в дереве */
  byKind: boolean;
  /** В системе есть папки */
  hasFolders: boolean;
  /** Почему строк нет */
  none: string;
}
/** Детекторы списком: страницами, вид и папка сменяют друг друга в одном столбце. */
export function DetectorTable({ rows, byKind, hasFolders, none }: Props) {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const wrap = useRef<HTMLDivElement>(null);
  const step = useWidthStep(wrap, STEPS);
  const narrow = step === 0;
  const ofKind = !hasFolders
    ? BY_KIND.filter((c) => c !== "folder")
    : BY_KIND.filter((c) => c !== "zone" || step === STEPS.length);
  const columns = narrow ? (byKind ? BY_KIND_NARROW : ALL_NARROW) : byKind ? ofKind : ALL;
  const [chosen, setSort] = useKept<{ by: Column; back: boolean } | null>("dets.sort", null);
  const sort =
    chosen && columns.includes(chosen.by) ? chosen : { by: columns[0] ?? "name", back: chosen?.back === true };
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const zoneText = (r: TableRow) => (r.zone ? t(`det.list.zone.${r.zone}`) : "");
  const stateText = (r: TableRow) => t(`det.list.state.${r.state}`);
  const value: Record<Column, (r: TableRow) => string> = {
    name: (r) => r.unit.name,
    kind: (r) => r.kind,
    camera: (r) => (r.onServer ? "" : (r.owner?.name ?? "")),
    // По месту в дереве, а не по имени: «Этаж 1» есть в каждом здании
    folder: (r) => String(r.folder()?.order ?? 1e6).padStart(7, "0"),
    place: (r) => r.place,
    zone: zoneText,
    state: stateText,
  };
  const compare = (a: string, b: string) => compareText(a, b, true);
  const of = value[sort.by];
  const sorted = rows.toSorted(
    (a, b) => compare(of(a), of(b)) * (sort.back ? -1 : 1) || compare(a.unit.name, b.unit.name),
  );
  const pages = usePages(sorted, LIST);
  const all = sorted.map((r) => r.unit.uid);
  const ids = pages.rows.map((r) => r.unit.uid);
  const open = (node: string, tab = "gen") => go({ ...place, app: "hw", node, tab }, { link: true });
  const flip = (uid: string) =>
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  return (
    <>
      <MarkBanner page={ids} all={all} />
      <div className="gtbl gtbl-cams-wrap" ref={wrap}>
        <table
          className={["gtbl-cams dl-tbl", byKind && "dl-of-kind", narrow && "dl-narrow"].filter(Boolean).join(" ")}
        >
          <thead>
            <tr className="gtbl-h">
              <th className="dl-c-chk lan-chk">
                <MarkBox ids={ids} title={t("tree.allOnPage")} label={t("tree.markPage")} />
              </th>
              {columns.map((by) => {
                const on = sort.by === by;
                const sortBy = () => setSort({ by, back: on && !sort.back });
                return (
                  <th
                    key={by}
                    className={on ? `lan-th ${CLASS[by]} on` : `lan-th ${CLASS[by]}`}
                    aria-sort={on ? (sort.back ? "descending" : "ascending") : "none"}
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
                      {t(`det.list.col.${by}`)}
                      {on && <Icon name={sort.back ? "arrow-down" : "arrow-up"} size={12} />}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pages.rows.map((row) => {
              const { uid } = row.unit;
              const on = marked.has(uid);
              const expanded = opened.has(uid);
              const off = row.unit.properties["enabled"] === false;
              return (
                <Fragment key={uid}>
                  <tr
                    data-unit={uid}
                    className={["gtbl-r dl-r", on && "on ts-on", off && "off"].filter(Boolean).join(" ")}
                    onClick={(e) => {
                      if (!(e.target instanceof Element && e.target.closest("button, input"))) open(uid);
                    }}
                  >
                    <td className="lan-chk">
                      <input
                        type="checkbox"
                        className="ts-chk"
                        aria-label={t("tree.markOne", { name: row.unit.name })}
                        checked={on}
                        onChange={() => mark([uid], !on)}
                      />
                    </td>
                    {columns.map((c) => (
                      <td key={c} title={c === "place" ? (row.builtin ? row.model : row.place) : undefined}>
                        {c === "name" ? (
                          <>
                            <NameCell row={row} expanded={expanded} onFlip={() => flip(uid)} onOpen={() => open(uid)} />
                            {narrow && !byKind && <span className="dl-2 sub">{row.owner?.name ?? "—"}</span>}
                          </>
                        ) : c === "camera" ? (
                          <>
                            <CameraCell row={row} icon={byKind} onOpen={() => open(uid)} />
                            {narrow && hasFolders && !row.onServer && <Folder of={row.folder()} second />}
                          </>
                        ) : c === "folder" ? (
                          row.onServer ? (
                            <span className="fl-none">—</span>
                          ) : (
                            <Folder of={row.folder()} />
                          )
                        ) : c === "place" ? (
                          <span className="dl-nm">
                            <Mark of={row.builtin ? "camera" : "server"} />
                            <span className="dl-link">{row.place}</span>
                          </span>
                        ) : c === "zone" && row.zone === "noLine" ? (
                          <span className="dl-warn">
                            <Icon name="triangle-alert" size={12} /> {zoneText(row)}
                          </span>
                        ) : c === "state" ? (
                          <span className="dl-nm">
                            <span className={row.state === "run" ? "bd" : "bd off"}>{stateText(row)}</span>
                            {row.zone === "noLine" && !columns.includes("zone") && (
                              <span className="dl-warn" role="img" aria-label={zoneText(row)} title={zoneText(row)}>
                                <Icon name="triangle-alert" size={12} />
                              </span>
                            )}
                          </span>
                        ) : (
                          value[c](row)
                        )}
                      </td>
                    ))}
                  </tr>
                  {expanded && <Subdetectors uid={uid} columns={columns} onOpen={open} />}
                </Fragment>
              );
            })}
            {!rows.length && (
              <tr>
                <td className="empty" colSpan={columns.length + 1}>
                  {none}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager {...pages} flat noun={t("place.det.noun", { n: rows.length })} />
    </>
  );
}

const ICONS = { det: "scan-eye", camera: "cctv", server: "server" } as const;
function Mark({ of }: { of: keyof typeof ICONS }) {
  return (
    <span className={`ici ici-${of}`}>
      <Icon name={ICONS[of]} />
    </span>
  );
}

interface CellProps {
  row: TableRow;
  onOpen: () => void;
}
function NameCell({ row: { unit }, expanded, onFlip, onOpen }: CellProps & { expanded: boolean; onFlip: () => void }) {
  const t = useT();
  const { data } = useQuery({ ...childrenQuery(unit.uid), enabled: expanded });
  const label = t(expanded ? "det.list.hideSubs" : "det.list.showSubs");
  return (
    <span className="dl-nm">
      {unit.hasChildren ? (
        <button
          type="button"
          className="dl-tw"
          aria-expanded={expanded}
          aria-label={label}
          title={label}
          onClick={onFlip}
        >
          <Chevron open={expanded} />
        </button>
      ) : (
        <span className="dl-tw" />
      )}
      <Mark of="det" />
      <button type="button" className="lk dl-link" title={unit.name} onClick={onOpen}>
        {unit.name}
      </button>
      {data && data.length > 0 && (
        <span className="dw-tsub" title={t("tree.subs", { n: data.length })}>
          <Icon name="list-tree" size={12} />
          {data.length}
        </span>
      )}
    </span>
  );
}
/** Папка камеры: родитель различает одноимённые «Этаж 1», «+5» не обрезается, все пути — в подсказке. */
function Folder({ of, second = false }: { of: FolderCell | null; second?: boolean }) {
  const t = useT();
  const cls = second ? "dl-2 sub dl-fld" : "dl-fld";
  if (!of) return <span className={second ? cls : `${cls} sub`}>{t("tree.group.nofolder")}</span>;
  return (
    <span className={cls} title={of.paths.join("\n")}>
      <span className="dl-link">
        {of.name}
        {of.above && <span className="sub"> · {of.above}</span>}
      </span>
      {of.more > 0 && <b className="dl-fld-n">+{of.more}</b>}
    </span>
  );
}
function CameraCell({ row: { owner, onServer, folder }, icon, onOpen }: CellProps & { icon: boolean }) {
  if (!owner) return <span className="fl-none">—</span>;
  if (onServer)
    return (
      <span className="dl-nm">
        <Mark of="server" />
        <span className="dl-link">{owner.name}</span>
      </span>
    );
  return (
    <span className="dl-nm">
      {icon && <Mark of="camera" />}
      <button
        type="button"
        className="lk dl-link"
        title={[owner.name, ...(folder()?.paths ?? [])].join("\n")}
        onClick={onOpen}
      >
        {owner.name}
      </button>
    </span>
  );
}

interface SubsProps {
  uid: string;
  columns: readonly Column[];
  onOpen: (node: string) => void;
}
function Subdetectors({ uid, columns, onOpen }: SubsProps) {
  const t = useT();
  const typeText = useTypeText();
  const { data } = useQuery(childrenQuery(uid));
  if (!data?.length)
    return (
      <tr className="gtbl-r dl-r dl-sr">
        <td className="lan-chk" />
        <td colSpan={columns.length}>
          <span className="dl-sr-in sub">{t(data ? "det.list.noSubs" : "common.loading")}</span>
        </td>
      </tr>
    );
  return data.map((sub, i) => {
    const off = sub.properties["enabled"] === false;
    return (
      <tr key={sub.uid} className={off ? "gtbl-r dl-r dl-sr off" : "gtbl-r dl-r dl-sr"} onClick={() => onOpen(sub.uid)}>
        <td className="lan-chk" />
        {columns.map((c) => (
          <td key={c} className={c === "kind" ? "sub" : undefined}>
            {c === "name" && (
              <span className="dl-nm dl-sr-in">
                <i className="dw-tdot" style={{ background: SUB_COLORS[i % SUB_COLORS.length] }} />
                <button type="button" className="lk dl-link" title={sub.name}>
                  {sub.name}
                </button>
              </span>
            )}
            {c === "kind" && typeText(sub, "subdetectorKind")}
            {c === "state" && <span className={off ? "bd off" : "bd"}>{t(off ? "badge.off" : "badge.on")}</span>}
          </td>
        ))}
      </tr>
    );
  });
}
