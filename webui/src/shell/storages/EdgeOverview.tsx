import { compareText } from "../../core/i18n/compare";
import { useKept, useKeptQuery } from "../../core/kept";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNames } from "../../form/RefField";
import { OVERVIEW, overviewState, replicationOf } from "../../form/storage/edge";
import { useEdges } from "../../form/storage/useEdgeDevices";
import { usePullRules } from "../../form/storage/usePullRules";
import { str } from "../../form/storage/volume";
import { matches } from "../../ui/pages";
import { FilterSearch } from "../../ui/FilterSearch";
import { Facets, fits, varied, type Facet, type Filter } from "../../form/Facets";
import { aboutKey, type EdgeLine, CLASSES, isBad, Row, unknownGaps } from "./EdgeRow";

/** «Сервер — Офис» → «Офис» */
const serverShort = (name: string) => name.replace(/^(Сервер|Server)\s*[—–-]\s*/i, "");

/** Встроенные хранилища домена или сервера: строка — камера, проблемы наверху. */
export function EdgeOverview({ place }: { place: Unit }) {
  const t = useT();
  const system = useSystem();
  const [q, setQ] = useKeptQuery(`eo:${place.uid}`);
  const [filter, setFilter] = useKept<Filter>("eo.filter", {}, place.uid);
  const onServer = isOf(system, place.kind, "vms.server/1");
  const { list, ready, error, retry } = useEdges(
    onServer ? (place.domainId ?? null) : place.uid,
    onServer ? place.uid : null,
  );
  const rulesOf = usePullRules(list);
  const servers = useNames([...new Set(list.map((d) => str(d.owner.properties["serverId"])).filter(Boolean))]);
  const lines = list.flatMap((device) =>
    device.cameras.map((camera): EdgeLine => {
      const { edge, onRecorder, owner } = device;
      const rules = rulesOf.camera(camera.uid);
      const { all, excluded } = replicationOf(edge.properties["replication"]);
      return {
        device,
        camera,
        rules,
        state: overviewState(edge, camera.uid, onRecorder, rules.length),
        rep: all && !(onRecorder && excluded.includes(camera.uid)) ? "all" : rules.length ? "rules" : "off",
        server: serverShort(servers.get(str(owner.properties["serverId"])) ?? t("eov.noServer")),
      };
    }),
  );
  const facets: Facet<EdgeLine>[] = [
    {
      id: "state",
      label: t("eov.dim.state"),
      of: (l) => l.state,
      text: (v) => t(`eov.state.${v as EdgeLine["state"]}`),
    },
    { id: "rep", label: t("eov.dim.rep"), of: (l) => l.rep, text: (v) => t(`eov.rep.${v as EdgeLine["rep"]}`) },
    { id: "server", label: t("eov.dim.server"), of: (l) => l.server, text: (v) => v },
  ];
  const found = lines.filter((l) => matches(q, l.camera.name, l.device.owner.name, l.server));
  const shown = found
    .filter((l) => fits(l, facets, filter))
    .toSorted(
      (a, b) =>
        OVERVIEW.indexOf(a.state) - OVERVIEW.indexOf(b.state) || compareText(a.camera.name, b.camera.name, true),
    );
  const where = onServer ? serverShort(place.name) : place.name;
  const bad = lines.filter((l) => isBad(l.state)).length;
  return (
    <section className="card">
      <div className="ch">{t("edge.list")}</div>
      <div className="cb">
        {error ? (
          <>
            <p className="sub">{t("eov.failed")}</p>
            <button type="button" className="btn s" onClick={retry}>
              {t("eov.reload")}
            </button>
          </>
        ) : !ready ? (
          <p className="sub">{t("common.loading")}</p>
        ) : !lines.length ? (
          <p className="sub">{t(onServer ? "eov.noneServer" : "eov.noneDomain", { name: where })}</p>
        ) : (
          <>
            <p className="sub eo-nt">
              {t(onServer ? "eov.introServer" : "eov.introDomain", { name: where })}{" "}
              {bad ? (
                <>
                  <b className="eo-bad">{t("eov.bad", { n: bad })}</b> {t("eov.top")}
                </>
              ) : lines.some(unknownGaps) ? null : (
                t("eov.good")
              )}
            </p>
            <FilterSearch
              value={q}
              placeholder={t("eov.search")}
              onChange={setQ}
              on={Object.keys(filter).length > 0}
              has={varied(lines, facets)}
              panel={(folded) => (
                <Facets
                  className=""
                  folded={folded}
                  always
                  max={6}
                  list={found}
                  of={lines.length}
                  facets={facets}
                  filter={filter}
                  onChange={setFilter}
                />
              )}
            />
            <details className="eo-legend">
              <summary>{t("eov.legend")}</summary>
              <dl>
                {OVERVIEW.filter((s) => lines.some((l) => l.state === s)).map((s) => (
                  <div key={s}>
                    <dt>
                      <span className={`er-st ${CLASSES[s]}`}>{t(`eov.state.${s}`)}</span>
                    </dt>
                    <dd>
                      {t(
                        aboutKey(
                          s,
                          lines.filter((l) => l.state === s),
                        ),
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
            {shown.length ? (
              <div className="eo-wrap">
                <table className="er-tbl eo-tbl">
                  <colgroup>
                    <col style={{ width: "28%" }} />
                    <col style={{ width: "24%" }} />
                    <col style={{ width: 150 }} />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{t("edge.gen.camera")}</th>
                      <th>{t("rec.edge.replication")}</th>
                      <th>{t("rec.edge.now")}</th>
                      <th>{t("eov.details")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((line) => (
                      <Row key={`${line.device.edge.uid}|${line.camera.uid}`} line={line} />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sub">{t("common.nothing")}</p>
            )}
            <p className="sub" style={{ marginBlockStart: 10 }}>
              {t("eov.note")}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
