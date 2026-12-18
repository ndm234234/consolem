import { useState, type ReactNode } from "react";
import { compareText } from "../../core/i18n/compare";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useKept } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Facets, fits, varied, type Facet, type Filter } from "../Facets";
import { useNames } from "../RefField";
import { DeleteDialog } from "../../tree/DeleteDialog";
import { MarkBanner } from "../../tree/MarkBanner";
import { useMark, useSelection } from "../../tree/selection";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { FilterSearch } from "../../ui/FilterSearch";
import { Icon } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { Pager } from "../../ui/Pager";
import { Popover } from "../../ui/Popover";
import { usePages } from "../../ui/usePages";
import { LinkCameras } from "./LinkCameras";
import type { AcsRow } from "./useAcsRows";
import "./acs.css";

const COLUMNS = ["name", "type", "template", "address", "system", "cameras", "vendor", "model"] as const;
type Column = (typeof COLUMNS)[number];
/** Производитель и модель системы видны, когда о них просят */
const USUAL: readonly Column[] = COLUMNS.slice(0, 6);
const LABEL: Record<Column, MessageKey> = {
  name: "acs.col.name",
  type: "acs.col.type",
  template: "acs.col.template",
  address: "acs.col.address",
  system: "acs.col.system",
  cameras: "acs.col.cameras",
  vendor: "acs.col.vendor",
  model: "acs.col.model",
};

interface Props {
  rows: readonly AcsRow[] | undefined;
  /** Чья таблица: у другого владельца поиск и фильтр свои */
  owner: string;
  /** Над поиском: переключатель вида */
  lead?: ReactNode;
  /** Рядом с кнопкой «Столбцы» */
  actions?: ReactNode;
  failed?: boolean;
}
/** Таблица объектов СКУД: поиск с воронкой, столбцы, отметки, страницы. */
export function AcsTable({ rows, owner, lead, actions, failed = false }: Props) {
  const t = useT();
  const { can } = useSystem();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const marked = useSelection((s) => s.ids);
  const [q, setQ] = useKept("acs.q", "", owner);
  const [filter, setFilter] = useKept<Filter>("acs.filter", {}, owner);
  const [sort, setSort] = useKept<{ by: Column; down: boolean }>("acs.sort", { by: "name", down: false }, owner);
  const [columns, setColumns] = useKept<readonly Column[]>("acs.cols", USUAL, owner);
  const [dialog, setDialog] = useState<"link" | "delete" | null>(null);
  const facets = useFacets();
  const list = (rows ?? []).filter((r) =>
    matches(q, r.name, r.type, r.template, r.address, r.system, r.vendor, r.model),
  );
  const shown = list
    .filter((r) => fits(r, facets, filter))
    .toSorted((a, b) => order(a, b, sort.by) * (sort.down ? -1 : 1));
  const pages = usePages(shown, `acs:${owner}`);
  const names = useNames([...new Set(pages.rows.flatMap((r) => r.cameras))]);
  const pageIds = pages.rows.map((r) => r.id);
  const allIds = shown.map((r) => r.id);
  const picked = shown.filter((r) => marked.has(r.id));
  const full = pageIds.length > 0 && pageIds.every((id) => marked.has(id));
  const visible = COLUMNS.filter((c) => columns.includes(c));
  if (!rows)
    return (
      <>
        {lead}
        <p className="sub lan-dom-note">{t(failed ? "acs.tbl.failed" : "acs.tbl.reading")}</p>
      </>
    );
  return (
    <div className="card" id="acsCard">
      <div className="cb">
        {lead}
        <FilterSearch
          value={q}
          placeholder={t("acs.tbl.find")}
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
              onChange={(f) => {
                // Модели зависят от производителя: сменили его — модель сброшена
                setFilter(f["vendor"] === filter["vendor"] ? f : without(f, "model"));
                pages.setPage(1);
              }}
            />
          )}
          actions={
            <>
              {actions}
              <Popover
                className="filt-pop acc-cols"
                still
                button={
                  <Button small>
                    {t("acs.tbl.columns")}
                    <ButtonChevron />
                  </Button>
                }
              >
                <ul aria-label={t("acs.tbl.columns")}>
                  {COLUMNS.map((c) => (
                    <li key={c}>
                      <label className="acc-cols-l">
                        <input
                          type="checkbox"
                          checked={columns.includes(c)}
                          // Название остаётся: по нему строку открывают
                          disabled={c === "name"}
                          onChange={(e) =>
                            setColumns(COLUMNS.filter((x) => (x === c ? e.target.checked : columns.includes(x))))
                          }
                        />{" "}
                        {t(LABEL[c])}
                      </label>
                    </li>
                  ))}
                </ul>
              </Popover>
            </>
          }
        />
        <div className="acs-sel">
          <MarkBanner page={pageIds} all={allIds} />
          {picked.length > 0 && (
            <>
              <span className="tfoot-gap" />
              <Button
                small
                disabled={!can("patchUnit")}
                {...(!can("patchUnit") && { "data-tip": t("acs.tbl.noRight") })}
                onClick={() => setDialog("link")}
              >
                {t("acs.tbl.link")}
              </Button>
              <Button small danger onClick={() => setDialog("delete")}>
                {t("acs.tbl.delete")}
              </Button>
            </>
          )}
        </div>
        <div className="lan-wrap">
          <table className="gtbl-cams lan-tbl lan-tbl-user acs-tbl">
            <thead>
              <tr className="gtbl-h">
                <th className="lan-chk">
                  <input
                    type="checkbox"
                    className="ts-chk"
                    checked={full}
                    disabled={!pageIds.length}
                    data-tip={t("tree.allOnPage")}
                    aria-label={t("tree.markPage")}
                    onChange={() => mark(pageIds, !full)}
                  />
                </th>
                {visible.map((by) => (
                  <th
                    key={by}
                    className={`lan-th acs-th-${by} ${sort.by === by ? "on" : ""}`}
                    onClick={() => setSort({ by, down: sort.by === by && !sort.down })}
                  >
                    <span className="gtbl-th-txt">
                      {t(LABEL[by])}
                      {sort.by === by && <Icon name={sort.down ? "arrow-down" : "arrow-up"} size={12} />}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pages.rows.map((row) => (
                <tr
                  key={row.id}
                  className={marked.has(row.id) ? "gtbl-r lan-r ts-on" : "gtbl-r lan-r"}
                  data-unit={row.id}
                  onClick={() => go({ ...place, app: "hw", node: row.id, tab: "gen" }, { link: true })}
                >
                  <td className="lan-chk">
                    <input
                      type="checkbox"
                      className="ts-chk"
                      aria-label={row.name}
                      checked={marked.has(row.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => mark([row.id], e.target.checked)}
                    />
                  </td>
                  {visible.map((c) => (
                    <td key={c} data-tip={tip(row, c, names, (n) => t("acs.tbl.cameraMore", { n }))}>
                      <Marked text={cell(row, c, names, (n) => t("acs.tbl.cameraMore", { n }))} q={q} />
                    </td>
                  ))}
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td className="empty" colSpan={visible.length + 1}>
                    {t("common.nothing")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pages} noun={t("acs.tbl.noun", { n: pages.total })} />
      </div>
      {dialog === "link" && <LinkCameras units={picked.map((r) => r.unit)} onClose={() => setDialog(null)} />}
      {dialog === "delete" && <DeleteDialog ids={picked.map((r) => r.id)} onClose={() => setDialog(null)} />}
    </div>
  );
}

/** Текст ячейки; камеры — главная и сколько ещё. */
function cell(row: AcsRow, column: Column, names: ReadonlyMap<string, string>, more: (n: number) => string): string {
  if (column !== "cameras") return row[column] || "—";
  const [main] = row.cameras;
  if (main === undefined) return "—";
  const rest = row.cameras.length - 1;
  return `${names.get(main) ?? "…"}${rest > 0 ? ` ${more(rest)}` : ""}`;
}

/** Подсказка ячейки: полный текст; у камер — все названия. */
function tip(row: AcsRow, column: Column, names: ReadonlyMap<string, string>, more: (n: number) => string): string {
  return column === "cameras" && row.cameras.length > 1
    ? row.cameras.map((uid) => names.get(uid) ?? "…").join(", ")
    : cell(row, column, names, more);
}

function order(a: AcsRow, b: AcsRow, by: Column): number {
  return by === "cameras" ? a.cameras.length - b.cameras.length : compareText(a[by], b[by], true);
}

const without = (filter: Filter, id: string): Filter =>
  Object.fromEntries(Object.entries(filter).filter(([key]) => key !== id));

/** По чему отбирают строки. */
function useFacets(): Facet<AcsRow>[] {
  const t = useT();
  const same = (value: string) => value;
  return [
    { id: "type", label: t("contents.dim.kind"), of: (r) => r.type, text: same },
    { id: "system", label: t("acs.dim.system"), of: (r) => r.system, text: same },
    { id: "vendor", label: t("contents.dim.vendor"), of: (r) => r.vendor, text: same },
    { id: "model", label: t("contents.dim.model"), of: (r) => r.model, text: same },
    {
      id: "state",
      label: t("contents.dim.state"),
      of: (r) => r.state,
      text: (v) => t(`domain.state.${v as AcsRow["state"]}`),
    },
    {
      id: "cameras",
      label: t("acs.dim.cameras"),
      of: (r) => (r.cameras.length ? "yes" : "no"),
      text: (v) => t(v === "yes" ? "acs.cam.has" : "acs.cam.hasNot"),
    },
  ];
}
