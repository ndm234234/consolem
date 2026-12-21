import { useT } from "../../core/i18n/I18n";
import { useVariant } from "../../core/variant";
import { Icon } from "../../ui/Icon";
import { usePeek } from "../usePeek";
import { AddDetectors } from "./AddDetectors";
import { DetectorSearch, DetectorsUnread } from "./DetectorSearch";
import { DetectorTable } from "./DetectorTable";
import type { Scope } from "./rows";
import { useDetectorList } from "./useDetectorList";

/** Срез «Детекторы»: общий список, без страницы своего объекта. */
export function DetectorsPage({ scope }: { scope: Scope }) {
  const t = useT();
  // Папок в дереве нет: они в фильтре и в столбце
  const flat = useVariant() === "flat";
  const list = useDetectorList(scope, { folders: flat });
  const peek = usePeek();
  const { rows, kind } = list;
  return (
    <>
      <div className="hd">
        {peek && <div className="cr">{peek}</div>}
        <div className="hd-act">
          <h1 className="hd-ti">
            {t("tree.slice.det")}
            {kind !== null && <span className="dl-ti-k"> · {kind}</span>}
          </h1>
          <AddDetectors scope={scope} />
        </div>
      </div>
      <div className="sc">
        {!rows ? (
          <DetectorsUnread list={list} />
        ) : !rows.length ? (
          <div className="fl-empty">
            <div className="fl-empty-ic">
              <span className="ici ici-det">
                <Icon name="scan-eye" />
              </span>
            </div>
            <p>{t("det.list.empty")}</p>
            <div className="fl-empty-act">
              <AddDetectors scope={scope} />
            </div>
          </div>
        ) : (
          <>
            <DetectorSearch list={list} />
            <DetectorTable
              rows={list.shown}
              byKind={kind !== null}
              {...(flat && { list: list.name, withFolder: true })}
            />
          </>
        )}
      </div>
    </>
  );
}
