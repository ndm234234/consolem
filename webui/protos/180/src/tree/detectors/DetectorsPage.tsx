import { useQuery } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { groupPlace } from "../../core/units/group";
import { unitQuery } from "../../core/units/queries";
import { Facets, varied } from "../../form/Facets";
import { serverDetectors } from "../../form/service/kinds";
import { openToServer, openToServerIn } from "../../form/service/wizard";
import { Button } from "../../ui/Button";
import { FilterSearch } from "../../ui/FilterSearch";
import { Icon } from "../../ui/Icon";
import { usePeek } from "../usePeek";
import { DetectorTable } from "./DetectorTable";
import { useKindChoice } from "./kindChoice";
import { useFresh, useKeepListFolder } from "./listFolder";
import type { Scope } from "./rows";
import { useAddDetectors } from "./useAddDetectors";
import { useDetectorFilter } from "./useDetectorFilter";
import { useDetectors } from "./useDetectors";

/** Внешний распознаватель и мультикамерный трекер создают у сервера. Сервер не выбран — его выбирают в мастере
 * (прототип 158: кнопка есть всегда). folder — папка списка: мастер начинает с её серверов. */
function AddToServer({ scope, folder }: { scope: Scope; folder: string }) {
  const t = useT();
  const uid = scope.of === "server" ? scope.uid : folder;
  const unit = useQuery({ ...unitQuery(uid), enabled: uid !== "" }).data;
  const open = () => {
    if (scope.of !== "server") openToServerIn(uid, unit?.domainId ?? "");
    else if (unit) openToServer(unit);
  };
  return (
    <Button disabled={uid !== "" && !unit} onClick={open}>
      <Icon name="plus" />
      {t("svc.toServer")}
    </Button>
  );
}

/** Срез «Детекторы»: вид выбирает дерево, остальное — фильтр. Открытая папка — тоже фильтр. */
export function DetectorsPage({ scope }: { scope: Scope }) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const { rows, error, retry } = useDetectors(scope);
  const kind = useKindChoice();
  const list = useDetectorFilter(rows);
  const wizard = useAddDetectors();
  const peek = usePeek();
  const [flash, setFlash] = useFresh();
  const { folder, facets, filter } = list;
  useKeepListFolder(folder?.id ?? "");
  const ofKind = rows?.filter((r) => kind === null || list.kindOf(r) === kind) ?? [];
  const found = ofKind.filter(list.worded);
  const shown = found.filter(list.fits).map(list.row);
  const on = Object.keys(filter).length > 0;
  const canAdd =
    system.can("createOperation") &&
    system.allows("DETECTORS_SETUP") &&
    [...system.kinds.values()].some((k) => isOf(system, k.kind, "vms.detector/1"));
  const add = (
    <>
      {serverDetectors(system).length > 0 && (
        <AddToServer scope={scope} folder={folder && !groupPlace(folder.id) ? folder.id : ""} />
      )}
      {canAdd && (
        <Button primary onClick={() => wizard.open()}>
          <Icon name="plus" />
          {t(wizard.started ? "det.list.continue" : "det.list.add")}
        </Button>
      )}
    </>
  );
  // Папка пуста сама по себе или строки убрали другие признаки: причина называет то, что надо снять
  const empty = folder !== null && !ofKind.some(list.inFolder);
  const none = !empty
    ? t(on ? "place.det.noneFit" : "common.nothing")
    : t(groupPlace(folder.id) ? "place.det.noneOutside" : "place.det.noneIn", {
        name: folder.name,
        nested: String(folder.nested),
        kind: kind ?? "",
        any: String(kind === null),
      });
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
              value={list.q}
              placeholder={t("det.list.find")}
              onChange={list.setQ}
              on={on}
              has={list.hasFolders || varied(rows, facets)}
              panel={(folded) => (
                <Facets
                  className=""
                  folded={folded}
                  always
                  max={6}
                  list={found}
                  of={ofKind.length}
                  facets={facets}
                  filter={filter}
                  onChange={list.setFilter}
                  auto={folder?.opened ? { flash, onFlashed: () => setFlash(false) } : undefined}
                />
              )}
            />
            <DetectorTable rows={shown} byKind={kind !== null} hasFolders={list.hasFolders} none={none} />
          </>
        )}
      </div>
    </>
  );
}
