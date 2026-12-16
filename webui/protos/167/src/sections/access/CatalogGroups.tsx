import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import type { CatalogEntry } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Popover } from "../../ui/Popover";
import { useAccess } from "./AccessProvider";
import { startConnect } from "./ConnectGroup";
import { DeleteGroup } from "./Delete";
import { List } from "./List";
import { catalogOf, equal, roleOf, type Catalog, type UserGroup } from "./model";
import { Card } from "./Page";
import { SyncButton, SyncState, useSyncAgo } from "./SyncState";
import { NodeLink } from "./UserParts";
import { nextRun } from "./useSchedule";
import { useMoment } from "./useWords";

/** Каталог, «Группы каталога»: состояние синхронизации и что подключено. */
export function CatalogGroups({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const { can } = useSystem();
  const { state } = useAccess();
  const [leaving, setLeaving] = useState<UserGroup | null>(null);
  const logins = new Set(state.users.map((u) => u.login.toLowerCase()));
  const isNew = (login: string) => !logins.has(login.toLowerCase());
  const groupFor = ({ dn }: CatalogEntry) =>
    state.groups.find((g) => g.source?.catalogId === catalog.id && g.source.dn === dn);
  return (
    <>
      <Status catalog={catalog} />
      <p className="acc-hint">{t("access.connectHint")}</p>
      <Card title={t("access.catalogEntries", { n: catalog.entries.length })}>
        <List
          name={`acc:catalog:${catalog.id}`}
          items={catalog.entries}
          text={(e) => [e.name, e.dn]}
          placeholder={t("access.findEntry")}
          empty={t("access.noEntries")}
          unit="access.unit.groups"
          head={() => (
            <tr>
              <th className="acc-ck" title={t("access.connectedTip")} />
              <th>{t("access.entry")}</th>
              <th>{t("access.entryKind")}</th>
              <th>{t("access.membersCount")}</th>
              <th>{t("access.newOnes")}</th>
              <th>{t("access.roles")}</th>
              <th />
            </tr>
          )}
          row={(e) => {
            const group = groupFor(e);
            return (
              <tr key={e.dn} className={group ? "" : "off"}>
                <td className="acc-ck">
                  <input
                    type="checkbox"
                    className="acc-rowchk"
                    aria-label={t("access.connectedOne", { name: e.dn })}
                    checked={!!group}
                    disabled={!can("applyAccess")}
                    // Галочку ставит черновик, когда окно подтвердили
                    onChange={() => (group ? setLeaving(group) : startConnect(catalog, e))}
                  />
                </td>
                <td>
                  {group ? <NodeLink node={`ug:${group.id}`}>{e.name}</NodeLink> : e.name}
                  <small className="acc-cmt">
                    {e.dn}
                    {group?.source && (
                      <>
                        {" · "}
                        {t("access.groupNamedLower", { name: group.name })} ·{" "}
                        <SyncState status={group.source.status} at={group.source.at} message={group.source.message} />
                      </>
                    )}
                  </small>
                </td>
                <td className="sub">{t(e.kind === "ou" ? "access.unitLower" : "access.groupLower")}</td>
                <td>{e.logins.length}</td>
                <td className={e.logins.some(isNew) ? undefined : "sub"}>{e.logins.filter(isNew).length}</td>
                <td>{group ? <RoleNames group={group} /> : <span className="sub">—</span>}</td>
                <td>
                  <Popover
                    gap={4}
                    className="acc-menu"
                    button={
                      <button type="button" className="lk">
                        {t("access.membersLower")}
                      </button>
                    }
                  >
                    <Logins entry={e} isNew={isNew} />
                  </Popover>
                </td>
              </tr>
            );
          }}
        />
      </Card>
      {leaving && <DeleteGroup group={leaving} onClose={() => setLeaving(null)} />}
    </>
  );
}

function RoleNames({ group }: { group: UserGroup }) {
  const t = useT();
  const { state } = useAccess();
  if (!group.roleIds.length) return <span className="acc-bad">{t("access.withoutRoles")}</span>;
  return group.roleIds.map((id) => (
    <span key={id} className="acc-chip sm">
      {roleOf(state, id)?.name ?? id}
    </span>
  ));
}

const SHOWN = 15;
function Logins({ entry, isNew }: { entry: CatalogEntry; isNew: (login: string) => boolean }) {
  const t = useT();
  return (
    <div className="acc-why">
      <b>{entry.dn}</b>
      <ul>
        {entry.logins.slice(0, SHOWN).map((login) => (
          <li key={login}>
            {login} {isNew(login) && <span className="sub">({t("access.newLower")})</span>}
          </li>
        ))}
      </ul>
      {entry.logins.length > SHOWN && <p className="sub">{t("access.more", { n: entry.logins.length - SHOWN })}</p>}
    </div>
  );
}

const BELOW = { margin: "10px 0 0" };
function Status({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const moment = useMoment();
  const ago = useSyncAgo();
  const { server } = useAccess();
  const { lastSyncAt } = catalog;
  // Расписание ещё в черновике — следующий запуск по часам, как на вкладке «Расписание»
  const saved = equal(catalogOf(server, catalog.id)?.schedule, catalog.schedule);
  const nextSyncAt = saved ? catalog.nextSyncAt : nextRun(catalog.schedule, new Date());
  return (
    <Card title={t("access.syncState")} head={<SyncButton catalogId={catalog.id} status={catalog.status} />}>
      <div className="g acc-g3">
        <div>
          <label>{t("access.lastSync")}</label>
          <div>{lastSyncAt ? `${moment(lastSyncAt)} · ${ago(lastSyncAt)}` : t("access.syncNever")}</div>
        </div>
        <div>
          <label>{t("access.nextSync")}</label>
          <div>{nextSyncAt ? moment(nextSyncAt) : "—"}</div>
        </div>
        <div>
          <label>{t("access.duration")}</label>
          <div>{catalog.durationSec ? t("access.seconds", { n: catalog.durationSec }) : "—"}</div>
        </div>
      </div>
      {catalog.status === "err" && (
        <div className="nt err" style={BELOW}>
          {t("access.syncFailed", { reason: catalog.message })}
        </div>
      )}
      {catalog.status === "run" && (
        <p className="acc-sync run" style={BELOW}>
          {t("access.syncBusy")}
        </p>
      )}
    </Card>
  );
}
