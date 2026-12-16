import { Fragment, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useAccess } from "./AccessProvider";
import { catalogOf, groupOf, roleOf, type User, type UserGroup } from "./model";
import { allRoleIds, isActive, isPast, isSoon, roleEnd, roleSources, type RoleSource } from "./people";
import { isForever, isLocked } from "./lock";
import { useGo } from "./useGo";
import { useNow } from "../../core/now";
import { useAccessReference, useDate, useMoment } from "./useWords";
import { type Selection } from "./Picks";

export function NodeLink({ node, tab, children }: { node: string; tab?: string; children: ReactNode }) {
  const go = useGo();
  return (
    <button
      type="button"
      className="lk"
      onClick={(e) => {
        e.stopPropagation();
        go(node, tab);
      }}
    >
      {children}
    </button>
  );
}

export function UserState({ user }: { user: User }) {
  const t = useT();
  const date = useDate();
  const { today } = useAccess();
  const { expiringSoonDays } = useAccessReference();
  const moment = useMoment();
  const now = useNow();
  const end = user.expiresDate;
  if (!user.enabled) return <span className="bd off">{t("access.userOff")}</span>;
  if (end && isPast(end, today)) return <span className="bd off">{t("access.expiredOn", { date: date(end) })}</span>;
  if (isLocked(user, now))
    return (
      <span className="bd off">
        {isForever(user)
          ? t("access.lock.stateForever")
          : t("access.lock.state", { when: moment(user.lockedUntil ?? "") })}
      </span>
    );
  if (end && isSoon(end, today, expiringSoonDays))
    return <span className="bd">{t("access.until", { date: date(end) })}</span>;
  return <span className="bd">{t("access.userOn")}</span>;
}

export function LdapChip({ user }: { user: User }) {
  const { state } = useAccess();
  if (!user.catalogId) return null;
  return (
    <span className="acc-chip sm" title={`LDAP ${catalogOf(state, user.catalogId)?.name ?? ""}`}>
      {"LDAP"}
    </span>
  );
}

/** Роли человека: срок и группа, от которой роль. */
export function RoleChips({ user }: { user: User }) {
  const t = useT();
  const date = useDate();
  const { state, today } = useAccess();
  const { expiringSoonDays } = useAccessReference();
  const list = roleSources(state, user);
  const groups = (...ids: (string | string[])[]) =>
    ids
      .flat()
      .map((id) => `«${groupOf(state, id)?.name ?? id}»`)
      .join(", ");
  if (!list.length) return <span className="sub">{t("access.noRolesNoLogin")}</span>;
  return list.map(({ roleId, via, alsoVia }) => {
    const end = roleEnd(state, user, roleId);
    const past = isPast(end, today);
    const tone = past ? " exp" : isSoon(end, today, expiringSoonDays) ? " warn" : "";
    return (
      <Fragment key={roleId}>
        <span
          className={`acc-chip${tone}`}
          title={past ? t("access.tip.termOver") : end ? t("access.activeUntil", { date: date(end) }) : undefined}
        >
          <NodeLink node={`role:${roleId}`}>{roleOf(state, roleId)?.name ?? roleId}</NodeLink>
          {end && <small> {past ? t("access.expired") : t("access.until", { date: date(end) })}</small>}
        </span>
        {via && (
          <span className="acc-chip sm grp" title={t("access.viaGroups", { list: groups(via, alsoVia) })}>
            {groupOf(state, via)?.name}
          </span>
        )}
      </Fragment>
    );
  });
}
/** Сколько ролей; имена — в подсказке. */
export function RoleCount({ user }: { user: User }) {
  const t = useT();
  const { state } = useAccess();
  const ids = allRoleIds(state, user);
  const names = ids.map((id) => roleOf(state, id)?.name ?? id).join(", ");
  return <span title={names || undefined}>{t("access.roles.n", { n: ids.length })}</span>;
}
export function EndChip({ end }: { end: string | null }) {
  const t = useT();
  const { today } = useAccess();
  const { expiringSoonDays } = useAccessReference();
  if (isPast(end, today)) return <span className="acc-chip exp sm">{t("access.termOver")}</span>;
  if (isSoon(end, today, expiringSoonDays)) return <span className="acc-chip warn sm">{t("access.termSoon")}</span>;
  return null;
}

/** Откуда роль: напрямую, через группу или и то и другое. */
export function Via({ source }: { source: RoleSource }) {
  const t = useT();
  const { state } = useAccess();
  const groups = [...(source.via ? [source.via] : []), ...source.alsoVia];
  const links = groups.map((id, i) => (
    <span key={id}>
      {i > 0 && ", "}
      <NodeLink node={`ug:${id}`}>{groupOf(state, id)?.name}</NodeLink>
    </span>
  ));
  if (!source.via)
    return (
      <>
        {t("access.direct")} {groups.length > 0 && <>· {t("access.alsoVia", { n: groups.length })} </>}
        {links}
      </>
    );
  return (
    <>
      {t("access.via", { n: groups.length })} {links}
    </>
  );
}

export function GroupSource({ group }: { group: UserGroup }) {
  const t = useT();
  const { state } = useAccess();
  return group.source ? (
    <span className="acc-chip sm acc-src cat" title={t("access.tip.catalogGroup")}>
      {t("access.catalogLower", {
        name: catalogOf(state, group.source.catalogId)?.name ?? group.source.catalogId,
      })}
    </span>
  ) : (
    <span className="acc-chip sm acc-src man" title={t("access.tip.manualGroup")}>
      {t("access.manual")}
    </span>
  );
}
export function GroupRoles({ group }: { group: UserGroup }) {
  const t = useT();
  const { state } = useAccess();
  if (!group.roleIds.length) return <span className="acc-bad">{t("access.none")}</span>;
  return group.roleIds.map((id) => (
    <span key={id} className="acc-chip sm">
      <NodeLink node={`role:${id}`} tab="global">
        {roleOf(state, id)?.name ?? id}
      </NodeLink>
    </span>
  ));
}
export function GroupTerm({ group }: { group: UserGroup }) {
  const t = useT();
  const date = useDate();
  const { today } = useAccess();
  const end = group.rolesUntil;
  if (!group.roleIds.length) return <span className="sub">—</span>;
  if (!end) return <span className="sub">{t("access.forever")}</span>;
  return isPast(end, today) ? (
    <span className="acc-bad">{t("access.endedOn", { date: date(end) })}</span>
  ) : (
    t("access.until", { date: date(end) })
  );
}
/** Роль, которую из списка дать может только администратор, — встроенная. */
export function AddRole({
  taken,
  label,
  onPick,
}: {
  taken: readonly string[];
  label: string;
  onPick: (id: string) => void;
}) {
  const { state, admin } = useAccess();
  return (
    <select
      style={{ width: "auto", minWidth: 220 }}
      aria-label={label}
      value=""
      onChange={(e) => onPick(e.target.value)}
    >
      <option value="">{label}</option>
      {state.roles
        .filter((r) => !taken.includes(r.id) && (!r.global.unr || admin))
        .map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
    </select>
  );
}

/** Строка списка людей. */
export const rowClass = (user: User, today: string, selection?: Selection, more = "") =>
  [more, !isActive(user, today) && "off", selection?.ids.has(user.id) && "sel"].filter(Boolean).join(" ");
