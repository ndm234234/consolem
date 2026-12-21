import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { deviceKinds } from "../../form/add/device";
import { openAddWizard } from "../../form/add/store";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useContents } from "../contents/useContents";
import { AddDetectors } from "./AddDetectors";
import { DetectorSearch, DetectorsUnread } from "./DetectorSearch";
import { DetectorTable } from "./DetectorTable";
import type { Scope } from "./rows";
import { useDetectorList } from "./useDetectorList";

/** Папка, в которую добавляют камеры и детекторы. */
export interface FolderPlace {
  uid: string;
  name: string;
  domainId: string;
}
interface Props {
  scope: Scope;
  /** Чья вкладка: папка, домен, сервер или группа «Без папки» */
  place: string;
  folder?: FolderPlace | undefined;
}
/** Вкладка «Детекторы» папки, домена и сервера: детекторы всех камер этого места. */
export function PlaceDetectors({ scope, place, folder }: Props) {
  const t = useT();
  const list = useDetectorList(scope, { place });
  const { rows, kind } = list;
  const add = <AddDetectors scope={scope} small folder={folder} split />;
  if (!rows)
    return (
      <div className="card">
        <div className="cb">
          <DetectorsUnread list={list} />
        </div>
      </div>
    );
  if (!rows.length)
    return folder ? <EmptyFolder folder={folder} add={add} /> : <None title={t("det.list.empty")}>{add}</None>;
  return (
    <>
      <div className="card">
        <div className="cb">
          <DetectorSearch list={list} actions={add} />
          {/* С фильтром число уже стоит в его строке «Показано N из M» */}
          {!Object.keys(list.filter).length && (
            <div className="fl-sum">{t(`place.det.sum.${scope.of}`, { n: rows.length })}</div>
          )}
          <DetectorTable rows={list.shown} byKind={kind !== null} list={list.name} />
        </div>
      </div>
      {(scope.of === "folder" || scope.of === "nofolder") && <p className="sub fl-hint">{t("place.det.hint")}</p>}
    </>
  );
}

/** Детекторов в папке нет: камеры есть — создать детекторы на них, камер нет — сначала добавить камеру. */
export function EmptyFolder({ folder, add, more }: { folder: FolderPlace; add: ReactNode; more?: ReactNode }) {
  const t = useT();
  const system = useSystem();
  const inside = useContents({ type: "folder", id: folder.uid, nested: true });
  if (!inside.items && !inside.error)
    return (
      <div className="card">
        <div className="cb sub">{t("common.loading")}</div>
      </div>
    );
  const cameras = inside.items?.some(({ node }) => isOf(system, node.kind, "vms.camera/1")) ?? true;
  if (cameras || inside.more)
    return (
      <None title={t("place.det.none")} hint={t("place.det.noneHint")}>
        {add}
        {more}
      </None>
    );
  return (
    <None title={t("place.det.noCameras")} hint={t("place.det.noCamerasHint")}>
      {deviceKinds(system).length > 0 && (
        <Button small primary onClick={() => openAddWizard({ domainId: folder.domainId, folderId: folder.uid })}>
          <Icon name="plus" />
          {t("addto.intoFolder")}
        </Button>
      )}
      {more}
    </None>
  );
}

function None({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="card">
      <div className="cb fl-empty">
        <span className="fl-empty-ic">
          <Icon name="scan-eye" size={28} />
        </span>
        <b>{title}</b>
        {hint && <p className="sub">{hint}</p>}
        <div className="fl-empty-act">{children}</div>
      </div>
    </div>
  );
}
