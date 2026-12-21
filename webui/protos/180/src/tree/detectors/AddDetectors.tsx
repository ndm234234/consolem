import { useQuery } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { hasWork, useOpenDetectorWizard, useWizard, type FolderRef } from "../../form/detectors/wizard/draft";
import { serverDetectors } from "../../form/service/kinds";
import { openToServer, openToServerIn } from "../../form/service/wizard";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { Menu } from "../../ui/Menu";
import type { Scope } from "./rows";

interface Props {
  scope: Scope;
  small?: boolean;
  /** Мастер сначала предлагает камеры этой папки */
  folder?: FolderRef | undefined;
  /** «Добавить на сервер» — под стрелкой: рядом стоят другие кнопки */
  split?: boolean;
}
/** «Добавить на сервер» и «Добавить детекторы». */
export function AddDetectors({ scope, small = false, folder, split = false }: Props) {
  const t = useT();
  const system = useSystem();
  const openDetectorWizard = useOpenDetectorWizard();
  const started = useWizard((s) => s.draft !== null && hasWork(s.draft));
  const canAdd =
    system.can("createOperation") &&
    system.allows("DETECTORS_SETUP") &&
    [...system.kinds.values()].some((k) => isOf(system, k.kind, "vms.detector/1"));
  const toServer = useToServer(scope);
  const onServer = serverDetectors(system).length > 0;
  const main = canAdd && (
    <Button small={small} primary onClick={() => openDetectorWizard(null, folder)}>
      <Icon name="plus" />
      {t(started ? "det.list.continue" : "det.list.add")}
    </Button>
  );
  if (split && main && onServer)
    return (
      <span className="btn-split">
        {main}
        <Menu
          align="end"
          button={
            <Button small primary className="btn-split-arrow" aria-label={t("addto.more")} title={t("addto.more")}>
              <ButtonChevron />
            </Button>
          }
          items={[{ id: "toServer", label: t("svc.toServer"), disabled: !toServer.ready, onPick: toServer.open }]}
        />
      </span>
    );
  return (
    <>
      {onServer && (
        <Button small={small} disabled={!toServer.ready} onClick={toServer.open}>
          <Icon name="plus" />
          {t("svc.toServer")}
        </Button>
      )}
      {main}
    </>
  );
}

/** Внешний распознаватель и мультикамерный трекер создают у сервера. Сервер не выбран — его выбирают в мастере
 * (прототип 158: кнопка есть всегда). */
function useToServer(scope: Scope) {
  const uid = scope.of === "server" || scope.of === "folder" ? scope.uid : "";
  const unit = useQuery({ ...unitQuery(uid), enabled: uid !== "" }).data;
  const open = () => {
    if (scope.of === "server") {
      if (unit) openToServer(unit);
    } else if (scope.of === "folder") openToServerIn(uid, unit?.domainId ?? "");
    else if (scope.of === "all") openToServerIn("", "");
    else openToServerIn(scope.domainId, scope.domainId);
  };
  return { ready: uid === "" || unit !== undefined, open };
}
