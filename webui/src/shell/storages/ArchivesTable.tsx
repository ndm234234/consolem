import { useKept, useKeptQuery } from "../../core/kept";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitsQuery } from "../../core/units/lists";
import { useNames } from "../../form/RefField";
import { useArchiveWords } from "../../form/storage/archive";
import { factsOf } from "../../form/storage/archiveFacts";
import { ColorDot } from "../../form/storage/ColorField";
import { colorOfArchive } from "../../form/storage/colors";
import { isFailover } from "../../form/storage/failover";
import { useSizeText } from "../../form/storage/size";
import { UnitLink } from "../../form/storage/UnitLink";
import { useStorages } from "../../form/storage/useVolumes";
import { str } from "../../form/storage/volume";
import { archiveIcon } from "../../core/kinds/archiveIcon";
import { MarkBanner } from "../../tree/MarkBanner";
import { useMark, useSelection } from "../../tree/selection";
import { Icon } from "../../ui/Icon";
import { kindIcon } from "../../ui/kindIcon";
import { matches } from "../../ui/pages";
import { Pager } from "../../ui/Pager";
import { SearchBox } from "../../ui/SearchBox";
import { usePages } from "../../ui/usePages";
import { COLUMNS, FILTERS, fits, sortArchives, type ArchiveLine, type Column, type Filter } from "./archives";

// Ширины столбцов в app.css — для таблицы без галочек
const WIDTHS = [30, "auto", 150, 176, 84, 66, 118];
const NUMBERS: readonly Column[] = ["days", "cams"];

const camerasOf = (archive: Unit) => unitsQuery({ implements: "vms.camera/1", archiveId: archive.uid });

/** Хранилища домена или сервера одной таблицей. Отмечают те же объекты, что в дереве. */
export function ArchivesTable({ place }: { place: Unit }) {
  const t = useT();
  const mark = useMark();
  const system = useSystem();
  const problemText = useProblemText();
  const { kindFull } = useArchiveWords();
  const [filter, setFilter] = useKept<Filter>("astor.filter", "all");
  const [sort, setSort] = useKept<{ by: Column; desc: boolean }>("astor.sort", { by: "owner", desc: false });
  const name = `astor:${place.uid}`;
  const [q, setQ] = useKeptQuery(name);
  const marked = useSelection((s) => s.ids);
  const of = isOf(system, place.kind, "vms.server/1") ? "server" : "domain";
  const { archives, volumes, ready, error } = useStorages(of === "server" ? (place.domainId ?? null) : place.uid);
  const list = archives.filter((a) => of === "domain" || a.parentId === place.uid || a.parentId === null);
  const names = useNames(list.flatMap((a) => a.parentId ?? a.domainId ?? []));
  const cameras = useQueries({
    // Хранилищ бывает сотни: камеры всех нужны, только чтобы расставить строки
    queries: list.map((a) => ({ ...camerasOf(a), enabled: sort.by === "cams" })),
  });
  const lines = list.map((archive, i): ArchiveLine => ({
    archive,
    facts: factsOf(archive, volumes),
    owner: names.get(archive.parentId ?? archive.domainId ?? "") ?? "—",
    cameras: cameras[i]?.data?.length ?? null,
  }));
  const found = lines.filter(
    (l) =>
      fits(l, filter) &&
      matches(
        q,
        l.archive.name,
        l.owner,
        kindFull(l.archive.kind, l.archive.properties["provider"]),
        ...volumes.filter((v) => v.parentId === l.archive.uid).map((v) => str(v.properties["disk"])),
      ),
  );
  const pages = usePages(sortArchives(found, sort.by, sort.desc), name);
  const shown = pages.rows.map((l) => l.archive.uid);
  return (
    <section className="card">
      <div className="ch">{t(`astor.title.${of}`)}</div>
      <div className="cb">
        {error ? (
          <div className="nt err">{problemText(error)}</div>
        ) : !ready ? (
          <p className="sub">{t("common.loading")}</p>
        ) : !lines.length ? (
          <p className="sub">{t(of === "domain" ? "astor.none" : "server.noStorages")}</p>
        ) : (
          <>
            <SearchBox
              value={q}
              placeholder={t("astor.search")}
              onChange={(v) => {
                setQ(v);
                pages.setPage(1);
              }}
            />
            <div className="lan-chips">
              {FILTERS.map((id) => {
                const n = lines.filter((l) => fits(l, id)).length;
                if (id === "error" && !n) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className={id === filter ? "stchip on" : "stchip"}
                    aria-pressed={id === filter}
                    onClick={() => {
                      setFilter(id);
                      pages.setPage(1);
                    }}
                  >
                    <span className="stchip-lab">
                      {t(id === "all" || id === "error" ? `astor.filter.${id}` : `astor.filter.${of}.${id}`)}
                    </span>
                    <span className={id === "error" ? "stchip-cnt bk-bad" : "stchip-cnt"}>{n}</span>
                  </button>
                );
              })}
            </div>
            <MarkBanner page={shown} all={found.map((l) => l.archive.uid)} />
            <table className="as-tbl">
              <colgroup>
                {WIDTHS.map((width, i) => (
                  <col key={i} style={{ width }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th className="ts-td">
                    <input
                      type="checkbox"
                      className="ts-chk"
                      aria-label={t("acam.checkPage")}
                      title={t("acam.page")}
                      checked={shown.length > 0 && shown.every((uid) => marked.has(uid))}
                      onChange={(e) => mark(shown, e.target.checked)}
                    />
                  </th>
                  {COLUMNS.map((by) => {
                    const on = sort.by === by;
                    const num = NUMBERS.includes(by) ? "as-num" : "";
                    return (
                      <th key={by} className={num} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
                        <button
                          type="button"
                          className={`as-th ${on ? "on" : ""} ${num}`}
                          onClick={() => setSort({ by, desc: on ? !sort.desc : by === "used" })}
                        >
                          {t(`astor.col.${by}`) + (on ? (sort.desc ? " ↓" : " ↑") : "")}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {pages.rows.map((line) => (
                  <Row key={line.archive.uid} line={line} place={place} marked={marked.has(line.archive.uid)} />
                ))}
              </tbody>
            </table>
            {!found.length && <p className="sub">{t(q ? "common.nothing" : "astor.filteredOut")}</p>}
            <Pager {...pages} noun={t("astor.noun", { n: found.length })} />
          </>
        )}
      </div>
    </section>
  );
}

const STATE_CLASS = { error: "bad", maint: "off", closed: "off", ok: "ok" } as const;

function Row({ line, place, marked }: { line: ArchiveLine; place: Unit; marked: boolean }) {
  const t = useT();
  const mark = useMark();
  const sizeText = useSizeText();
  const slice = useNav((s) => s.place.slice);
  const go = useNav((s) => s.go);
  const { archive, facts, owner } = line;
  const { kindFull } = useArchiveWords();
  const code = archiveIcon(useSystem(), archive.kind);
  const icon = kindIcon(code ?? "archive");
  const cameras = useQuery(camerasOf(archive)).data?.length;
  const ownerId = archive.parentId ?? archive.domainId ?? "";
  const { used } = facts;
  const days = archive.properties["retentionDays"];
  const open = () => go({ app: "hw", node: archive.uid, ...(slice && { slice }) }, { link: true });
  return (
    <tr
      tabIndex={0}
      className={marked ? "ts-on" : undefined}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) open();
      }}
    >
      <td className="ts-td" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          className="ts-chk"
          aria-label={archive.name}
          checked={marked}
          onChange={(e) => mark([archive.uid], e.target.checked)}
        />
      </td>
      <td className="as-nm">
        <span className="as-name" title={`${archive.name} · ${kindFull(archive.kind, archive.properties["provider"])}`}>
          <span className={`ici ici-${code ?? "archive"}`}>{icon && <Icon name={icon} />}</span>
          <ColorDot color={colorOfArchive(archive)} />
          <span>{archive.name}</span>
          {isFailover(archive) && <span className="tag">{t("arc.failover")}</span>}
        </span>
      </td>
      <td title={owner}>{ownerId === place.uid ? owner : <UnitLink uid={ownerId}>{owner}</UnitLink>}</td>
      <td>
        {used === null ? (
          <span className="as-num">{sizeText(facts.sizeBytes)}</span>
        ) : (
          <span className="as-use">
            <span className={`as-bar ${used >= 90 ? "bad" : used >= 75 ? "warn" : ""}`}>
              <i style={{ width: `${used}%` }} />
            </span>
            <span className="as-num">{t("astor.used", { n: used, size: sizeText(facts.sizeBytes) })}</span>
          </span>
        )}
      </td>
      <td className="as-num">{typeof days === "number" ? t("astor.days", { n: days }) : "—"}</td>
      <td className="as-num">{cameras ?? "…"}</td>
      <td>
        <span
          className={`pf-st ${STATE_CLASS[facts.state]}`}
          title={facts.state === "closed" ? t("astor.closedHint") : undefined}
        >
          {t(`astor.state.${facts.state}`)}
        </span>
      </td>
    </tr>
  );
}
