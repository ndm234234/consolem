import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";

import { useAccess } from "./AccessProvider";
import { emailProblem } from "./checks";
import { EditField, EndDate, Labeled, SwitchLine, TextField } from "./Controls";
import { patchUsers } from "./edits";
import { catalogOf, roleOf, type User } from "./model";
import { Card } from "./Page";
import { activeRoles, allRoleIds, canSignIn, isActive, isAdmin, isPast, isSoon, isStale, roleEnd } from "./people";

import { UserGroups, UserRoles } from "./UserRoles";
import { useAccessReference, useAgo, useDate } from "./useWords";

/** Пользователь, «Учётная запись». Себя выключить и свои роли менять нельзя. */
export function UserAccount({ user }: { user: User }) {
  const { can, feature } = useSystem();
  return (
    <>
      <Warnings user={user} />
      <Account user={user} />
      {feature("accessSessions") && <Sessions user={user} />}
      <UserRoles user={user} />
      {can("listAccessGroups") && <UserGroups user={user} />}
    </>
  );
}

function Warnings({ user }: { user: User }) {
  const t = useT();
  const ago = useAgo();
  const date = useDate();
  const { state, server, today, admin } = useAccess();
  const { staleDays, expiringSoonDays } = useAccessReference();
  const list: [string, boolean][] = [];
  const add = (text: string, bad = false) => list.push([text, bad]);
  const end = user.expiresDate;
  const over = allRoleIds(state, user).filter((id) => isPast(roleEnd(state, user, id), today));
  if (!admin && isAdmin(server, user, today)) add(t("access.warn.admin"), true);
  if (!user.enabled) add(t("access.warn.off"));
  else if (end && isPast(end, today)) add(t("access.warn.expired", { date: date(end) }), true);
  else if (!activeRoles(state, user, today).length)
    add(
      over.length === 1 && over[0]
        ? t("access.warn.roleOver", {
            name: roleOf(state, over[0])?.name ?? "",
            date: date(roleEnd(state, user, over[0]) ?? ""),
          })
        : t(over.length ? "access.warn.rolesOver" : "access.warn.noRoles"),
      true,
    );
  else if (!canSignIn(state, user, today)) add(t("access.warn.noLogin"), true);
  if (isActive(user, today) && end && isSoon(end, today, expiringSoonDays))
    add(t("access.warn.soon", { date: date(end) }));
  if (user.enabled && isStale(user, today, staleDays)) add(t("access.warn.stale", { when: ago(user.lastLoginDate) }));
  return list.map(([text, bad]) => (
    <div key={text} className={bad ? "nt err" : "nt"}>
      {text}
    </div>
  ));
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return <Labeled label={label}>{(id) => <input id={id} type="text" value={value} readOnly disabled />}</Labeled>;
}
function Account({ user }: { user: User }) {
  const t = useT();
  const ago = useAgo();
  const date = useDate();
  const { can } = useSystem();
  const { state, myId, change } = useAccess();
  const write = can("applyAccess");
  const me = user.id === myId;
  const catalog = user.catalogId ? (catalogOf(state, user.catalogId)?.name ?? user.catalogId) : null;
  const patch = (fields: Partial<User>) => change(patchUsers(user.id, () => fields));
  return (
    <Card title={t("access.account")}>
      <div className="g acc-g3">
        <ReadOnly label={t("access.login")} value={user.login} />
        <EditField
          label={t("access.name")}
          value={user.name}
          check={(name) => (name.trim() ? null : "access.fillIn")}
          disabled={!write || !!catalog}
          onChange={(name) => patch({ name })}
        />
        <EditField
          label={t("access.email")}
          value={user.email}
          check={emailProblem}
          disabled={!write || !!catalog}
          onChange={(email) => patch({ email })}
        />
        <ReadOnly label={t("access.source")} value={catalog ? `LDAP · ${catalog}` : t("access.localAccount")} />
        <ReadOnly
          label={t("access.lastLogin")}
          value={user.lastLoginDate ? `${date(user.lastLoginDate)} · ${ago(user.lastLoginDate)}` : t("access.never")}
        />
        <div>
          <label>{t("access.accountUntil")}</label>
          <EndDate
            wide
            label={t("access.accountUntil")}
            value={user.expiresDate}
            disabled={!write || me}
            onChange={(expiresDate) => patch({ expiresDate })}
          />
        </div>
      </div>
      {catalog && (
        <p className="acc-hint" style={{ margin: "8px 0 0" }}>
          {t("access.fromCatalogNote", { name: catalog })}
        </p>
      )}
      <SwitchLine
        on={user.enabled}
        label={t("access.enabled")}
        disabled={!write || me}
        title={me ? t("access.notYourselfOff") : undefined}
        note={me && t("access.notYourselfOff")}
        style={{ marginBlockStart: 8 }}
        onChange={(enabled) => patch({ enabled })}
      >
        {t(user.enabled ? "access.enabled" : "access.disabled")}
      </SwitchLine>
      {user.password ? (
        <div className="nt" style={{ margin: "10px 0 0" }}>
          {t("access.password.pending")}
        </div>
      ) : (
        !catalog &&
        user.hasPassword === false && (
          <div className="nt err" style={{ margin: "10px 0 0" }}>
            {t("access.password.none")}
          </div>
        )
      )}
    </Card>
  );
}

const MAX_SESSIONS = 99;
export const sessionCount = (text: string) => Math.min(MAX_SESSIONS, Math.max(0, Math.round(Number(text) || 0)));
function Sessions({ user }: { user: User }) {
  const t = useT();
  const { can } = useSystem();
  const { change } = useAccess();
  const field = (key: "webSessions" | "mobileSessions", label: string) => (
    <TextField
      type="number"
      min={0}
      max={MAX_SESSIONS}
      label={label}
      value={String(user[key])}
      disabled={!can("applyAccess")}
      onChange={(v) => change(patchUsers(user.id, () => ({ [key]: sessionCount(v) })))}
    />
  );
  return (
    <Card title={t("access.sessions")}>
      <p className="acc-hint">{t("access.sessionsHint")}</p>
      <div className="g">
        {field("webSessions", t("access.sessionsWeb"))}
        {field("mobileSessions", t("access.sessionsMobile"))}
      </div>
    </Card>
  );
}
