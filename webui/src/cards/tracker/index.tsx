import { useQuery } from "@tanstack/react-query";
import { type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { compareText } from "../../core/i18n/compare";
import { useT } from "../../core/i18n/I18n";
import type { ProfileCard } from "../../core/kinds/card";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useKeptQuery } from "../../core/kept";
import { unitsByIds, unitsQuery } from "../../core/units/lists";
import { SchemaCard } from "../../form/SchemaCard";
import { useUnitSchema } from "../../form/useUnitSchema";
import { Card } from "../../ui/Card";
import { matches } from "../../ui/pages";
import { Pager } from "../../ui/Pager";
import { SearchBox } from "../../ui/SearchBox";
import { toast } from "../../ui/toasts";
import { usePages } from "../../ui/usePages";
import { camerasOf, keptSources, sourceRows, type SourceRow } from "./rows";

const SOURCES = "sources";
const MAPS = "mapIds";
const MAP_KIND = "monitor.map";
const ST_DOT: Record<SourceRow["state"], string> = {
  ok: "st-run",
  noCalibration: "st-license",
  notSelected: "st-off",
  noDetector: "st-off",
  noCamera: "st-off",
  offMap: "st-license",
  noRecog: "st-license",
  gone: "st-nosignal",
  wait: "st-off",
  fail: "st-nosignal",
};

/** Мультикамерный трекер: поля по схеме; карты и источники — своими блоками, как в старой (прототип 148). */
function TrackerCard({ unit, tab }: { unit: Unit; tab: string }) {
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  return (
    <SchemaCard unit={unit} schema={schema} tab={tab} hide={[SOURCES, MAPS]}>
      <MapsAndSources unit={unit} />
    </SchemaCard>
  );
}

const asList = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

function MapsAndSources({ unit }: { unit: Unit }) {
  const t = useT();
  const { can, limits, kinds } = useSystem();
  const sources = asList(useDrafts((s) => shown(unit, s.drafts[unit.uid], ["properties", SOURCES])));
  const mapIds = asList(useDrafts((s) => shown(unit, s.drafts[unit.uid], ["properties", MAPS])));
  const writable = (name: string) => can("patchUnit") && isWritable(unit, name);
  const hasMaps = kinds.has(MAP_KIND);
  const mapsQuery = useQuery({ ...unitsQuery({ kind: MAP_KIND }), enabled: hasMaps });
  const maps = (mapsQuery.data ?? [])
    .filter((m) => unit.domainId === null || m.domainId === null || m.domainId === unit.domainId)
    .toSorted((a, b) => compareText(a.name, b.name, true));
  const picked = maps.filter((m) => mapIds.includes(m.uid));
  const detectors = useQuery(
    unitsQuery({ implements: "vms.detector/1", ...(unit.domainId !== null && { domainId: unit.domainId }) }),
  ).data;
  // Источник не из домена трекера (или удалён): читаем его по uid
  const strange = detectors ? sources.filter((uid) => !detectors.some((d) => d.uid === uid)).toSorted() : [];
  const extra = useQuery({
    queryKey: ["units", "ids", strange],
    enabled: strange.length > 0,
    queryFn: () => unitsByIds(strange, limits.idsMax),
  }).data;
  const detectorOf = (uid: string) =>
    detectors?.find((d) => d.uid === uid) ?? (extra ? (extra.find((d) => d.uid === uid) ?? null) : undefined);
  const cameraIds = [
    ...new Set([
      ...picked.flatMap((m) => camerasOf(m).map((c) => c.camera)),
      ...sources.flatMap((uid) => detectorOf(uid)?.parentId ?? []),
    ]),
  ].sort();
  const cameras = useQuery({
    queryKey: ["units", "ids", cameraIds],
    enabled: cameraIds.length > 0,
    queryFn: () => unitsByIds(cameraIds, limits.idsMax),
  });
  const cameraOf = (uid: string) =>
    cameras.isError ? null : cameras.data ? (cameras.data.find((c) => c.uid === uid) ?? null) : undefined;

  if (hasMaps && !mapsQuery.data)
    return (
      <Card title={t("trk.maps")}>
        <p className="sub">{t(mapsQuery.isError ? "trk.mapsFail" : "common.loading")}</p>
      </Card>
    );
  const rows = sourceRows(picked, sources, {
    camera: cameraOf,
    detectorsOf: (camera) => detectors?.filter((d) => d.parentId === camera),
    detector: detectorOf,
  });
  const toggleMap = (uid: string) => {
    const next = mapIds.includes(uid) ? mapIds.filter((x) => x !== uid) : [...mapIds, uid];
    editUnit(unit, ["properties", MAPS], next);
    if (next.length >= mapIds.length) return;
    // Как в старой (removeSourcesNotOnRemainingMaps Axxon One): источники камер, которых нет на оставшихся картах, уходят
    const left = keptSources(
      sources,
      maps.filter((m) => next.includes(m.uid)),
      (d) => detectorOf(d)?.parentId ?? undefined,
    );
    if (left.length === sources.length) return;
    editUnit(unit, ["properties", SOURCES], left);
    toast(t("trk.removed", { n: sources.length - left.length }));
  };
  const toggleSource = (uid: string) =>
    editUnit(
      unit,
      ["properties", SOURCES],
      sources.includes(uid) ? sources.filter((x) => x !== uid) : [...sources, uid],
    );
  const roMaps = !writable(MAPS);
  const roSources = !writable(SOURCES);
  const dash = (v: string | null) => v ?? <span className="sub">—</span>;
  return (
    <>
      {hasMaps && (
        <Card
          title={t("trk.maps")}
          mark={
            maps.length > 0 && (
              <span className="sub">{t("trk.mapsPicked", { n: picked.length, total: maps.length })}</span>
            )
          }
        >
          <Paged
            name={`trkmaps:${unit.uid}`}
            items={maps}
            text={(m) => [m.name]}
            placeholder={t("trk.mapsFind")}
            empty={t("trk.mapsNone")}
            note={<p className="sub">{t("trk.mapsNote")}</p>}
            wrap={(body) => (
              <table className="acc-tbl">
                <colgroup>
                  <col style={{ width: 32 }} />
                  <col />
                  <col style={{ width: 160 }} />
                </colgroup>
                <tbody>{body}</tbody>
              </table>
            )}
            row={(m) => (
              <tr key={m.uid}>
                <td className="lan-chk">
                  <input
                    type="checkbox"
                    checked={mapIds.includes(m.uid)}
                    disabled={roMaps}
                    aria-label={m.name}
                    onChange={() => toggleMap(m.uid)}
                  />
                </td>
                <td>{m.name}</td>
                <td className="sub">{t("trk.mapCams", { n: camerasOf(m).length })}</td>
              </tr>
            )}
          />
        </Card>
      )}
      <Card title={t("trk.sources")} mark={<span className="sub">{t("trk.picked", { n: sources.length })}</span>}>
        <p className="sub">{t("trk.sourcesNote")}</p>
        <Paged
          name={`trksrc:${unit.uid}`}
          items={rows}
          text={(r) => [r.map?.name ?? t("trk.offMaps"), r.camera, r.detector, t(`trk.st.${r.state}`)]}
          placeholder={t("trk.find")}
          empty={t(mapIds.length ? "trk.noRows" : "trk.pickMaps")}
          wrap={(body) => (
            <table className="acc-tbl">
              <colgroup>
                <col style={{ width: "22%" }} />
                <col style={{ width: "22%" }} />
                <col />
                <col style={{ width: "30%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t("trk.map")}</th>
                  <th>{t("trk.camera")}</th>
                  <th>{t("trk.detector")}</th>
                  <th>{t("trk.state")}</th>
                </tr>
              </thead>
              <tbody>{body}</tbody>
            </table>
          )}
          row={(r) => {
            const tip = r.state === "ok" || r.state === "wait" ? undefined : t(`trk.tip.${r.state}`);
            return (
              <tr key={r.key}>
                <td>{r.map ? r.map.name : <span className="sub">{t("trk.offMaps")}</span>}</td>
                <td>{dash(r.camera)}</td>
                <td>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {r.detectorId !== null && (
                      <input
                        type="checkbox"
                        checked={r.on}
                        disabled={roSources || (r.other && !r.on)}
                        aria-label={r.detector ?? t("trk.detector")}
                        onChange={() => r.detectorId !== null && toggleSource(r.detectorId)}
                      />
                    )}
                    {dash(r.detector)}
                  </span>
                </td>
                <td>
                  <span className={`st-dot ${ST_DOT[r.state]}`} />
                  <span data-tip={tip}>{t(`trk.st.${r.state}`)}</span>
                </td>
              </tr>
            );
          }}
        />
      </Card>
    </>
  );
}

interface PagedProps<T> {
  /** Имя списка: его поиск и страницу помнят до перезагрузки */
  name: string;
  items: readonly T[];
  text: (item: T) => readonly unknown[];
  placeholder: string;
  empty: string;
  /** Строка над списком */
  note?: ReactNode;
  wrap: (rows: ReactNode) => ReactNode;
  row: (item: T) => ReactNode;
}
/** Список с поиском и страницами внутри блока карточки, как listBodyHtml старой. */
function Paged<T>({ name, items, text, placeholder, empty, note, wrap, row }: PagedProps<T>) {
  const t = useT();
  const [q, setQ] = useKeptQuery(name);
  const found = items.filter((x) => matches(q, ...text(x)));
  const pages = usePages(found, name);
  if (!items.length)
    return (
      <>
        {note}
        <p className="sub">{empty}</p>
      </>
    );
  return (
    <>
      {note}
      <SearchBox
        value={q}
        placeholder={placeholder}
        onChange={(v) => {
          setQ(v);
          pages.setPage(1);
        }}
      />
      <div className="pg-rows">
        {found.length ? wrap(pages.rows.map(row)) : <p className="sub">{t("common.nothing")}</p>}
      </div>
      <Pager {...pages} noun={t("trk.rows", { n: found.length })} />
    </>
  );
}

export const trackerCard: ProfileCard = {
  for: "kind:tracker.global",
  tabs: () => [{ id: "gen", label: "card.main" }],
  Card: TrackerCard,
  planYesNo: true,
};
