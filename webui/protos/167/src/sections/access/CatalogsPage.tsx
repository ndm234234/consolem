import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { catalogOf, equal } from "./model";
import { Card, Page } from "./Page";
import { SyncState } from "./SyncState";
import { useGo } from "./useGo";
import { useMoment } from "./useWords";
import { useScheduleText } from "./useSchedule";
import { startWizard } from "./wizardStore";

export function CatalogsPage() {
  const t = useT();
  const go = useGo();
  const moment = useMoment();
  const schedule = useScheduleText();
  const { can } = useSystem();
  const { state, server } = useAccess();
  return (
    <Page
      crumbs={[
        ["", t("rail.access")],
        ["ugroups", t("access.groups")],
      ]}
      title={t("access.catalogs")}
      sub={t("access.intro")}
      actions={
        can("applyAccess") && (
          <Button small primary onClick={() => startWizard("catalog")}>
            {t("access.addCatalog")}
          </Button>
        )
      }
    >
      <p className="acc-hint">{t("access.catalogsHint")}</p>
      <Card title={t("access.catalogs")}>
        {state.catalogs.length ? (
          <table className="acc-tbl">
            <thead>
              <tr>
                <th>{t("access.catalog")}</th>
                <th>{t("access.server")}</th>
                <th>{t("access.sync")}</th>
                <th>{t("access.schedule")}</th>
                <th>{t("access.connectedGroups")}</th>
              </tr>
            </thead>
            <tbody>
              {state.catalogs.map((c) => (
                <tr key={c.id} className="click" onClick={() => go(`cat:${c.id}`)}>
                  <td>
                    <button type="button" className="lk">
                      {c.name}
                    </button>
                    {!equal(c, catalogOf(server, c.id)) && <span className="acc-mod"> ●</span>}
                  </td>
                  <td className="sub">{`${c.host}:${c.port}${c.ssl ? " · SSL" : ""}`}</td>
                  <td>
                    <SyncState status={c.status} at={c.lastSyncAt} message={c.message} />
                    {c.lastSyncAt && c.status === "ok" && <small className="acc-cmt">{moment(c.lastSyncAt)}</small>}
                  </td>
                  <td>{schedule(c.schedule)}</td>
                  <td>{state.groups.filter((g) => g.source?.catalogId === c.id).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="sub">{t("access.noCatalogs")}</p>
        )}
      </Card>
    </Page>
  );
}
