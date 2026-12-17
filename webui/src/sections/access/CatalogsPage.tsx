import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { startCatalog } from "./CatalogWizard";
import { editedIds } from "./changes";
import { List } from "./List";
import { Card, Page } from "./Page";
import { SyncState } from "./SyncState";
import { RowMenu } from "./TreeMenu";
import { useGo } from "./useGo";
import { useMoment } from "./useWords";
import { useCatalogSync } from "./useCatalogSync";
import { useScheduleText } from "./useSchedule";

export function CatalogsPage() {
  const t = useT();
  const go = useGo();
  const moment = useMoment();
  const schedule = useScheduleText();
  const { can } = useSystem();
  const { state, server, admin } = useAccess();
  const edited = editedIds(server.catalogs, state.catalogs);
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
          <Button
            small
            primary
            disabled={!admin}
            title={admin ? undefined : t("ldap.guarded")}
            onClick={() => startCatalog(state.catalogs, t)}
          >
            {t("access.addCatalog")}
          </Button>
        )
      }
    >
      <p className="acc-hint">{t("access.catalogsHint")}</p>
      <Card title={t("access.catalogs")}>
        <List
          name="acc:catalogs"
          items={state.catalogs}
          text={(c) => [c.name, c.host]}
          placeholder={t("ldap.find")}
          empty={t("access.noCatalogs")}
          unit="ldap.unit"
          tools={<SyncAll />}
          head={() => (
            <tr>
              <th>{t("access.catalog")}</th>
              <th>{t("access.server")}</th>
              <th>{t("access.sync")}</th>
              <th>{t("access.schedule")}</th>
              <th>{t("access.connectedGroups")}</th>
              <th>{t("ldap.users")}</th>
            </tr>
          )}
          row={(c) => (
            <RowMenu
              key={c.id}
              node={`cat:${c.id}`}
              area={
                <tr className="click" onClick={() => go(`cat:${c.id}`)}>
                  <td>
                    <button type="button" className="lk">
                      {c.name}
                    </button>
                    {edited.has(c.id) && <span className="acc-mod"> ●</span>}
                  </td>
                  <td className="sub">{`${c.host}:${String(c.port)}${c.ssl ? " · SSL" : ""}`}</td>
                  <td>
                    <SyncState status={c.status} at={c.lastSyncAt} message={c.message} />
                    {c.lastSyncAt && c.status === "ok" && <small className="acc-cmt">{moment(c.lastSyncAt)}</small>}
                  </td>
                  <td>{schedule(c.schedule)}</td>
                  <td>{state.groups.filter((g) => g.source?.catalogId === c.id).length}</td>
                  <td>{state.users.filter((u) => u.catalogId === c.id).length}</td>
                </tr>
              }
            />
          )}
        />
      </Card>
    </Page>
  );
}

/** Все каталоги сразу; пока хоть один синхронизируется — остановка. */
function SyncAll() {
  const t = useT();
  const sync = useCatalogSync();
  const { server } = useAccess();
  const running = server.catalogs.filter((c) => c.status === "run").map((c) => c.id);
  if (!sync.can || !server.catalogs.length) return null;
  return running.length > 0 && sync.canStop ? (
    <Button
      small
      busy={sync.busy}
      disabled={!!sync.stopOff}
      data-tip={sync.stopOff}
      onClick={() => void sync.stop(running)}
    >
      {t("ldap.stopAll")}
    </Button>
  ) : (
    <Button
      small
      busy={sync.busy}
      disabled={running.length > 0 || !!sync.off}
      data-tip={sync.off}
      onClick={() => void sync.start(server.catalogs.map((c) => c.id))}
    >
      {t("ldap.syncAll")}
    </Button>
  );
}
