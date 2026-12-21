import { compareText } from "../../core/i18n/compare";
import { useKept } from "../../core/kept";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { useTypeText } from "../../form/detectors/useTypeText";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { childrenQuery } from "../../core/units/queries";
import { Chevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { MarkBox } from "../contents/MarkBox";
import { MarkBanner } from "../MarkBanner";
import { useMark, useSelection } from "../selection";
import type { DetectorRow, DetectorState, ZoneWord } from "./rows";

/** Строка с тем, что написано в ячейках. */
export interface TableRow extends DetectorRow {
  kind: string;
  place: string;
  model: string;
  builtin: boolean;
  /** null — у объекта сервера зоны нет */
  zone: ZoneWord | null;
  state: DetectorState;
}
type Column = "name" | "kind" | "camera" | "place" | "zone" | "state";
const CLASS: Record<Column, string> = {
  name: "dl-c-nm",
  kind: "dl-c-k",
  camera: "dl-c-cam",
  place: "dl-c-pl",
  zone: "dl-c-z",
  state: "dl-c-st",
};
// Вид выбран: его столбец лишний, а строки отличает камера
const BY_KIND: Column[] = ["camera", "name", "place", "zone", "state"];
const ALL: Column[] = ["name", "kind", "camera", "place", "zone", "state"];
const SUB_COLORS = ["#c084fc", "#f59e0b", "#22d3ee", "#f472b6"];

export function DetectorTable({ rows, byKind }: { rows: readonly TableRow[]; byKind: boolean }) {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const columns = byKind ? BY_KIND : ALL;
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
    place: (r) => r.place,
    zone: zoneText,
    state: stateText,
  };
  const compare = (a: string, b: string) => compareText(a, b, true);
  const of = value[sort.by];
  const sorted = rows.toSorted(
    (a, b) => compare(of(a), of(b)) * (sort.back ? -1 : 1) || compare(a.unit.name, b.unit.name),
  );
  const ids = sorted.map((r) => r.unit.uid);
  const open = (node: string, tab = "gen") => go({ ...place, app: "hw", node, tab }, { link: true });
  const flip = (uid: string) =>
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  return (
    <>
      <MarkBanner page={ids} all={ids} />
      <div className="gtbl gtbl-cams-wrap">
        <table className="gtbl-cams dl-tbl">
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
            {sorted.map((row) => {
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
                          <NameCell row={row} expanded={expanded} onFlip={() => flip(uid)} onOpen={() => open(uid)} />
                        ) : c === "camera" ? (
                          <CameraCell row={row} icon={byKind} onOpen={() => open(uid)} />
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
                          <span className={row.state === "run" ? "bd" : "bd off"}>{stateText(row)}</span>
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
                  {t("common.nothing")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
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
function CameraCell({ row: { owner, onServer }, icon, onOpen }: CellProps & { icon: boolean }) {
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
      <button type="button" className="lk dl-link" title={owner.name} onClick={onOpen}>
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
