import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";

import { useAccess } from "./AccessProvider";
import { emailProblem } from "./checks";
import { EditField, EndDate, Labeled, SwitchLine, TextField } from "./Controls";
import { linkOf } from "./logins";
import { patchUsers } from "./edits";
import { LockNote } from "./LockNote";
import { catalogOf, roleOf, userOf, type User } from "./model";
import { Card } from "./Page";
import { activeRoles, allRoleIds, canSignIn, isActive, isAdmin, isPast, isSoon, isStale, roleEnd } from "./people";

import { MAX_SESSIONS, sessionCount } from "./sessions";
import { UserGroups, UserRoles } from "./UserRoles";
import { Button } from "../../ui/Button";
import { useCatalogPeople } from "./useCatalogUsers";
import { useGo } from "./useGo";
import { useLinkActions } from "./useLinkActions";
import { useLoginProblem } from "./useLoginRules";
import "./catalog.css";
import { toast } from "../../ui/toasts";
import { useAccessReference, useAgo, useDate } from "./useWords";

/** Пользователь, «Учётная запись». Себя выключить и свои роли менять нельзя. */
export function UserAccount({ user }: { user: User }) {
  const { can, feature } = useSystem();
  return (
    <>
      <LockNote user={user} />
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
  if (user.loginInvalid) add(t("access.warn.loginInvalid"));
  return list.map(([text, bad]) => (
    <div key={text} className={bad ? "nt err" : "nt"}>
      {text}
    </div>
  ));
}

/** Логин локального пользователя. Негодный не уходит в черновик: поле возвращает прежний. */
function LoginField({ user }: { user: User }) {
  const t = useT();
  const { change } = useAccess();
  const problemOf = useLoginProblem();
  const [typed, setTyped] = useState<string | null>(null);
  const login = typed?.trim() ?? user.login;
  const why = login === user.login ? null : problemOf(login, user.id);
  const save = () => {
    setTyped(null);
    if (login === user.login) return;
    if (why) toast(why);
    else if (change(patchUsers(user.id, () => ({ login })))) toast(t("access.login.changed"));
  };
  return (
    <div onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()}>
      <TextField label={t("access.login")} value={typed ?? user.login} error={why} onChange={setTyped} />
    </div>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return <Labeled label={label}>{(id) => <input id={id} type="text" value={value} readOnly disabled />}</Labeled>;
}
function Account({ user }: { user: User }) {
  const t = useT();
  const ago = useAgo();
  const date = useDate();
  const { can } = useSystem();
  const { state, server, myId, change } = useAccess();
  // Вход по коду меняют сразу, а не черновиком. Нет поля — состояние неизвестно
  const byCode = userOf(server, user.id)?.twoFactorEnabled;
  const write = can("applyAccess");
  const me = user.id === myId;
  const catalog = user.catalogId ? (catalogOf(state, user.catalogId)?.name ?? user.catalogId) : null;
  // Почту такой каталог не отдаёт: её ведут здесь
  const people = useCatalogPeople();
  const patch = (fields: Partial<User>) => change(patchUsers(user.id, () => fields));
  return (
    <Card title={t("access.account")}>
      <div className="g acc-g3">
        {write && !catalog ? <LoginField user={user} /> : <ReadOnly label={t("access.login")} value={user.login} />}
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
          disabled={!write || (!!catalog && !people)}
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
        {byCode !== undefined && (
          <ReadOnly label={t("twoFactor.label")} value={t(byCode ? "twoFactor.state.on" : "twoFactor.state.off")} />
        )}
      </div>
      <LdapLink user={user} />
      {catalog && (
        <p className="acc-hint" style={{ margin: "8px 0 0" }}>
          {t(people ? "ldap.link.fromCatalog" : "access.fromCatalogNote", { name: catalog })}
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
      {user.mustChangePassword && (
        <div className="nt" style={{ margin: "10px 0 0" }}>
          {t("access.password.mustChangeOn")}
        </div>
      )}
    </Card>
  );
}

/** Связь с записью каталога: под каким логином входит, кнопки. */
function LdapLink({ user }: { user: User }) {
  const t = useT();
  const go = useGo();
  const on = useCatalogPeople();
  const { state } = useAccess();
  const { items, windows } = useLinkActions(user);
  const { catalogId } = user;
  const link = linkOf(user);
  if (!on) return null;
  return (
    <>
      {catalogId && (
        <div className="g ldap-link">
          <ReadOnly label={t("ldap.login")} value={link.login} />
          <ReadOnly label="DN" value={link.dn || t("ldap.link.noDn")} />
        </div>
      )}
      <div className="ldap-acts">
        {catalogId && catalogOf(state, catalogId) && (
          <Button small onClick={() => go(`cat:${catalogId}`, "users")}>
            {t("ldap.link.open")}
          </Button>
        )}
        {items.map((x) => (
          <Button key={x.id} small disabled={x.disabled} data-tip={x.title} onClick={x.onPick}>
            {x.label}
          </Button>
        ))}
      </div>
      {windows}
    </>
  );
}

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
      <p className="acc-hint">
        {t("access.sessionsHint")}
        <br />
        {t("access.sessionsNote")}
      </p>
      <div className="g">
        {field("webSessions", t("access.sessionsWeb"))}
        {field("mobileSessions", t("access.sessionsMobile"))}
      </div>
    </Card>
  );
}
