import { useKept, useKeptQuery } from "../../core/kept";
import { useQuery } from "@tanstack/react-query";
import { modelOf } from "../../core/units/modelOf";
import { unitQuery } from "../../core/units/queries";
import { serverDetectors } from "../../form/service/kinds";
import { openToServer, openToServerIn } from "../../form/service/wizard";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Facets, fits, varied, type Facet, type Filter } from "../../form/Facets";
import { hasWork, useOpenDetectorWizard, useWizard } from "../../form/detectors/wizard/draft";
import { useNames } from "../../form/RefField";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { FilterSearch } from "../../ui/FilterSearch";
import { DetectorTable, type TableRow } from "./DetectorTable";
import { stateOf, zoneOf, type DetectorRow, type DetectorState, type Scope, type ZoneWord } from "./rows";
import { chooseKind, useKindChoice } from "./kindChoice";
import { useDetectorKind, useDetectors } from "./useDetectors";
import { usePeek } from "../usePeek";
import { useNoLicense } from "./useNoLicense";

/** Внешний распознаватель и мультикамерный трекер создают у сервера. Сервер не выбран — его выбирают в мастере
 * (прототип 158: кнопка есть всегда). */
function AddToServer({ scope }: { scope: Scope }) {
  const t = useT();
  const uid = scope.of === "server" || scope.of === "folder" ? scope.uid : "";
  const unit = useQuery({ ...unitQuery(uid), enabled: uid !== "" }).data;
  const open = () => {
    if (scope.of === "server") {
      if (unit) openToServer(unit);
    } else if (scope.of === "folder") openToServerIn(uid, unit?.domainId ?? "");
    else if (scope.of === "all") openToServerIn("", "");
    else openToServerIn(scope.domainId, scope.domainId);
  };
  return (
    <Button disabled={uid !== "" && !unit} onClick={open}>
      <Icon name="plus" />
      {t("svc.toServer")}
    </Button>
  );
}

/** Срез «Детекторы»: детекторы открытого домена, сервера или папки. */
export function DetectorsPage({ scope }: { scope: Scope }) {
  const t = useT();
  const openDetectorWizard = useOpenDetectorWizard();
  const system = useSystem();
  const problemText = useProblemText();
  const { rows, error, retry } = useDetectors(scope);
  const kindOf = useDetectorKind();
  const noLicense = useNoLicense(rows?.map((r) => r.unit) ?? []);
  const started = useWizard((s) => s.draft !== null && hasWork(s.draft));
  const kind = useKindChoice();
  const peek = usePeek();
  const [q, setQ] = useKeptQuery("dets");
  const [rest, setRest] = useKept<Filter>("dets.filter", {});
  const filter: Filter = kind === null ? rest : { ...rest, kind };
  const servers = useNames([...new Set(rows?.flatMap((r) => r.serverId || []))].slice(0, system.limits.idsMax));
  const state = (u: Unit): DetectorState => (noLicense(u) ? "license" : stateOf(u));
  const byId = new Map(rows?.map((r) => [r.unit.uid, r]));
  const ofRow = (of: (r: DetectorRow) => string) => (u: Unit) => {
    const row = byId.get(u.uid);
    return row ? of(row) : "";
  };
  const place = (r: DetectorRow | undefined) => (r?.unit.properties["builtin"] === true ? "camera" : "server");
  const model = (r: DetectorRow | undefined) => (r?.owner ? modelOf(r.owner) : "");
  const isDetector = (r: DetectorRow) => isOf(system, r.unit.kind, "vms.detector/1");
  const serverName = (uid: string) => servers.get(uid) ?? uid;
  const facets: Facet[] = [
    { id: "kind", label: t("det.list.kinds"), of: ofRow(kindOf), text: (v) => v },
    {
      id: "place",
      label: t("det.list.place"),
      of: (u) => place(byId.get(u.uid)),
      text: (v) => t(`det.place.${v as "camera" | "server"}`),
    },
    { id: "server", label: t("contents.dim.server"), of: (u) => byId.get(u.uid)?.serverId ?? "", text: serverName },
    { id: "model", label: t("contents.dim.model"), of: (u) => model(byId.get(u.uid)), text: (v) => v },
    { id: "state", label: t("contents.dim.state"), of: state, text: (v) => t(`det.list.state.${v as DetectorState}`) },
    {
      id: "zone",
      label: t("det.list.zone"),
      of: ofRow((r) => (isDetector(r) ? zoneOf(r.unit) : "")),
      text: (v) => t(`det.list.zone.${v as ZoneWord}`),
    },
  ];
  const found = rows?.filter((r) => matches(q, r.unit.name, kindOf(r), r.owner?.name ?? "", model(r))) ?? [];
  const shown = found
    .filter((r) => fits(r.unit, facets, filter))
    .map((r): TableRow => ({
      ...r,
      kind: kindOf(r),
      place: place(r) === "camera" ? t("det.place.camera") : serverName(r.serverId) || t("det.place.server"),
      builtin: place(r) === "camera",
      model: model(r),
      zone: isDetector(r) ? zoneOf(r.unit) : null,
      state: state(r.unit),
    }));
  const canAdd =
    system.can("createOperation") &&
    system.allows("DETECTORS_SETUP") &&
    [...system.kinds.values()].some((k) => isOf(system, k.kind, "vms.detector/1"));
  const add = (
    <>
      {serverDetectors(system).length > 0 && <AddToServer scope={scope} />}
      {canAdd && (
        <Button primary onClick={() => openDetectorWizard(null)}>
          <Icon name="plus" />
          {t(started ? "det.list.continue" : "det.list.add")}
        </Button>
      )}
    </>
  );
  return (
    <>
      <div className="hd">
        {peek && <div className="cr">{peek}</div>}
        <div className="hd-act">
          <h1 className="hd-ti">
            {t("tree.slice.det")}
            {kind !== null && <span className="dl-ti-k"> · {kind}</span>}
          </h1>
          {add}
        </div>
      </div>
      <div className="sc">
        {error && !rows ? (
          <div className="nt err">
            {problemText(error)}{" "}
            <button type="button" className="lk" onClick={retry}>
              {t("common.retry")}
            </button>
          </div>
        ) : !rows ? (
          <p className="sub">{t("common.loading")}</p>
        ) : !rows.length ? (
          <div className="fl-empty">
            <div className="fl-empty-ic">
              <span className="ici ici-det">
                <Icon name="scan-eye" />
              </span>
            </div>
            <p>{t("det.list.empty")}</p>
            <div className="fl-empty-act">{add}</div>
          </div>
        ) : (
          <>
            <FilterSearch
              value={q}
              placeholder={t("det.list.find")}
              onChange={setQ}
              on={Object.keys(filter).length > 0}
              has={varied(
                rows.map((r) => r.unit),
                facets,
              )}
              panel={(folded) => (
                <Facets
                  className=""
                  folded={folded}
                  always
                  max={6}
                  list={found.map((r) => r.unit)}
                  of={rows.length}
                  facets={facets}
                  filter={filter}
                  onChange={({ kind: next, ...others }) => {
                    chooseKind(next ?? null);
                    setRest(others);
                  }}
                />
              )}
            />
            <DetectorTable rows={shown} byKind={kind !== null} />
          </>
        )}
      </div>
    </>
  );
}
