import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import type { CatalogEntry } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Popover } from "../../ui/Popover";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { knownLogins } from "./catalogLink";
import { dnName, isDn, modeOf } from "./catalogModes";
import { startConnect } from "./ConnectGroup";
import { Foot, TextField } from "./Controls";
import { patchCatalog } from "./edits";
import { DeleteGroup } from "./Delete";
import { List } from "./List";
import { catalogOf, equal, roleOf, userOf, type Catalog, type UserGroup } from "./model";
import { Card } from "./Page";
import { SyncButton, SyncState, useSyncAgo } from "./SyncState";
import { syncOffer } from "./offerStore";
import { useResultText } from "./SyncResult";
import { NodeLink } from "./UserParts";
import { nextRun } from "./schedulePeriod";
import { useMoment, useWords } from "./useWords";
import { someOf } from "./words";

/** Каталог, «Группы каталога»: состояние синхронизации и что подключено. */
export function CatalogGroups({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const { can } = useSystem();
  const { state, admin, change } = useAccess();
  const words = useWords();
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState<UserGroup | null>(null);
  const known = knownLogins(state, catalog.id);
  const isNew = (login: string) => !known(login);
  const groupFor = ({ dn }: CatalogEntry) =>
    state.groups.find((g) => g.source?.catalogId === catalog.id && g.source.dn === dn);
  const mode = modeOf(catalog);
  const byGroups = mode === "groups";
  const write = can("applyAccess");
  const people = state.users.filter((u) => u.catalogId === catalog.id).length;
  const newRoles = (catalog.rolesForNewUsers ?? []).flatMap((id) => roleOf(state, id)?.name ?? []);
  // Подключённой группы нет в списке каталога: её добавили по DN или каталог сменил режим поиска
  const listed = new Set(catalog.entries.map((e) => e.dn));
  const unlisted = state.groups.flatMap(({ source, memberIds }): CatalogEntry[] =>
    source?.catalogId === catalog.id && !listed.has(source.dn)
      ? [
          {
            dn: source.dn,
            name: dnName(source.dn),
            kind: source.kind,
            logins: memberIds.flatMap((id) => userOf(state, id)?.login ?? []),
          },
        ]
      : [],
  );
  const all = [...unlisted, ...catalog.entries];
  const entries = byGroups ? all : all.filter(groupFor);
  const turnOn = () => {
    if (change(patchCatalog(catalog.id, () => ({ searchMode: "groups" })))) toast(t("ldap.groupsOff.done"));
  };
  return (
    <>
      <Status catalog={catalog} />
      {byGroups ? (
        <p className="acc-hint">{t("access.connectHint")}</p>
      ) : (
        <>
          <p className="acc-hint">
            {newRoles.length
              ? t("ldap.entry", { n: people, roles: someOf(newRoles, words) })
              : t("ldap.entry.none", { n: people })}
          </p>
          <div className="nt ldap-turn">
            <span>{t("ldap.groupsOff", { mode: t(`ldap.mode.${mode}`) })}</span>
            {write && admin && (
              <Button small onClick={turnOn}>
                {t("ldap.groupsOff.turn")}
              </Button>
            )}
          </div>
        </>
      )}
      <Card
        title={
          byGroups ? t("access.catalogEntries", { n: entries.length }) : t("ldap.connected", { n: entries.length })
        }
        head={
          byGroups &&
          write && (
            <Button small onClick={() => setAdding(true)}>
              {t("ldap.byDn")}
            </Button>
          )
        }
      >
        <List
          name={`acc:catalog:${catalog.id}`}
          items={entries}
          text={(e) => [e.name, e.dn]}
          placeholder={t("access.findEntry")}
          empty={t(byGroups ? "access.noEntries" : "ldap.noConnected")}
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
                  {byGroups && group?.source?.at && group.source.status === "ok" && !listed.has(e.dn) && (
                    <small className="acc-cmt acc-bad">{t("ldap.byDn.missing")}</small>
                  )}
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
      {adding && <AddByDn catalog={catalog} onClose={() => setAdding(false)} />}
      {leaving && <DeleteGroup group={leaving} onClose={() => setLeaving(null)} />}
    </>
  );
}

/** Группа, которой в списке нет: её называют по DN. */
function AddByDn({ catalog, onClose }: { catalog: Catalog; onClose: () => void }) {
  const t = useT();
  const { state } = useAccess();
  const [typed, setTyped] = useState("");
  const dn = typed.trim();
  const is = (other: string) => other.toLowerCase() === dn.toLowerCase();
  const taken = state.groups.some((g) => g.source?.catalogId === catalog.id && is(g.source.dn));
  const why = dn && (!isDn(dn) ? t("ldap.byDn.bad") : taken ? t("ldap.byDn.taken") : null);
  const done = () => {
    if (!dn || why) return;
    const known = catalog.entries.find((e) => is(e.dn));
    onClose();
    startConnect(catalog, known ?? { dn, name: dnName(dn) }, !known);
  };
  return (
    <Dialog
      title={t("ldap.byDn")}
      onClose={onClose}
      onEnter={done}
      foot={<Foot action={t("access.next")} disabled={!dn || !!why} onClose={onClose} onDone={done} />}
    >
      <TextField
        label={t("ldap.byDn.dn")}
        value={typed}
        placeholder="CN=Operators,OU=Groups,DC=corp,DC=local"
        error={why || null}
        onChange={setTyped}
      />
    </Dialog>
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
  const resultText = useResultText();
  const { server } = useAccess();
  const { lastSyncAt } = catalog;
  // Расписание в черновике или сервер не назвал запуск — по часам, как на вкладке «Расписание»
  const saved = equal(catalogOf(server, catalog.id)?.schedule, catalog.schedule);
  const nextSyncAt = (saved && catalog.nextSyncAt) || nextRun(catalog.schedule, new Date());
  const off = catalog.schedule.enabled === false;
  const people = useSystem().feature("accessCatalogUsers");
  const result = catalog.lastResult;
  return (
    <Card title={t("access.syncState")} head={<SyncButton catalogId={catalog.id} status={catalog.status} />}>
      <div className="g acc-g3">
        <div>
          <label>{t("access.lastSync")}</label>
          <div>{lastSyncAt ? `${moment(lastSyncAt)} · ${ago(lastSyncAt)}` : t("access.syncNever")}</div>
        </div>
        <div>
          <label>{t("access.nextSync")}</label>
          <div>{off ? t("ldap.auto.offLong") : nextSyncAt ? moment(nextSyncAt) : "—"}</div>
        </div>
        <div>
          <label>{t("access.duration")}</label>
          <div>{catalog.durationSec ? t("access.seconds", { n: catalog.durationSec }) : "—"}</div>
        </div>
      </div>
      {people && <p className="sub ldap-what">{t("ldap.sync.what")}</p>}
      {result && catalog.status !== "run" && (
        <div className="ldap-turn" style={BELOW}>
          <span>{t("ldap.result.last", { what: resultText(result) })}</span>
          {(result.changes.length > 0 || result.errors.length > 0) && (
            <Button small onClick={() => syncOffer.setState({ shown: catalog.id })}>
              {t("ldap.result.show")}
            </Button>
          )}
        </div>
      )}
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
