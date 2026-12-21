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
import { useFresh, useKeepListPlace } from "./listPlace";
import { useAddDetectors } from "./useAddDetectors";
import { useDetectorFilter } from "./useDetectorFilter";
import { ALL, useDetectors } from "./useDetectors";

/** Внешний распознаватель и мультикамерный трекер создают у сервера. Сервер не выбран — его выбирают в мастере
 * (прототип 158: кнопка есть всегда). uid — место списка: сервер или папка, с её серверов мастер начинает. */
function AddToServer({ uid }: { uid: string }) {
  const t = useT();
  const system = useSystem();
  const unit = useQuery({ ...unitQuery(uid), enabled: uid !== "" }).data;
  const open = () => {
    if (unit && isOf(system, unit.kind, "vms.server/1")) openToServer(unit);
    else openToServerIn(uid, unit?.domainId ?? "");
  };
  return (
    <Button disabled={uid !== "" && !unit} onClick={open}>
      <Icon name="plus" />
      {t("svc.toServer")}
    </Button>
  );
}

/** Срез «Детекторы»: вид выбирает дерево, остальное — фильтр. Открытая папка и открытый сервер — тоже фильтр, если они
 * кого-то скрывают. */
export function DetectorsPage() {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const read = useDetectors(ALL);
  const { rows } = read;
  const kind = useKindChoice();
  const list = useDetectorFilter(rows);
  const wizard = useAddDetectors();
  const peek = usePeek();
  const [flash, setFlash] = useFresh();
  const { at, by, facets, filter } = list;
  useKeepListPlace(at);
  const failed = read.error && !rows ? read : list.error ? list : null;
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
      {serverDetectors(system).length > 0 && <AddToServer uid={at && !groupPlace(at.id) ? at.id : ""} />}
      {canAdd && (
        <Button primary onClick={() => wizard.open()}>
          <Icon name="plus" />
          {t(wizard.started ? "det.list.continue" : "det.list.add")}
        </Button>
      )}
    </>
  );
  // Место пусто само по себе или строки убрали другие признаки: причина называет то, что надо снять
  const empty = by && !ofKind.some(list.placed) ? by : null;
  const none = !empty
    ? t(on ? "place.det.noneFit" : "common.nothing")
    : t(
        groupPlace(empty.id)
          ? "place.det.noneOutside"
          : empty.of === "server"
            ? "place.det.noneServer"
            : "place.det.noneIn",
        { name: empty.name, nested: String(empty.nested), kind: kind ?? "", any: String(kind === null) },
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
        {failed ? (
          <div className="nt err">
            {problemText(failed.error)}{" "}
            <button type="button" className="lk" onClick={failed.retry}>
              {t("common.retry")}
            </button>
          </div>
        ) : !rows || at === undefined ? (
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
                  auto={by?.opened ? { flash, onFlashed: () => setFlash(false) } : undefined}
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
