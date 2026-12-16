import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Icon } from "../../ui/Icon";
import { useRich } from "./useRich";
import { useAccess } from "./AccessProvider";
import { toggle } from "./edits";
import { groupOf, roleOf, userOf, type User, type UserGroup } from "./model";
import { allRoleIds } from "./people";
import { receivers, type Who } from "./roleWho";
import { useDate } from "./useWords";

interface Props {
  value: Who;
  onChange: (patch: Partial<Who>) => void;
  /** Под выбранными */
  children: ReactNode;
}
type Chip = "all" | "picked" | "none" | "ldap";

/** Мастер роли, «Группы и пользователи»: слева — кого выбрать, справа — выбранные. */
export function RoleWizardPick({ value, onChange, children }: Props) {
  const t = useT();
  const { can } = useSystem();
  const { state, myId } = useAccess();
  // Система без групп (с 0.77.0): выбирают только пользователей
  const groupsOn = can("listAccessGroups");
  const [users, setUsers] = useState(!groupsOn || (!value.groupIds.length && value.userIds.length > 0));
  const [chip, setChip] = useState<Chip>("all");
  const [q, setQ] = useState("");
  const pool = state.users.filter((u) => u.id !== myId);
  const tests: Record<Chip, (u: User) => boolean> = {
    all: () => true,
    picked: (u) => value.userIds.includes(u.id),
    none: (u) => !allRoleIds(state, u).length,
    ldap: (u) => !!u.catalogId,
  };
  const labels = {
    all: t("access.all"),
    picked: t("access.pickedOnes"),
    none: t("access.groupFilter.noRoles"),
    ldap: "LDAP",
  };
  const word = q.trim().toLowerCase();
  const has = (...texts: string[]) => texts.some((x) => x.toLowerCase().includes(word));
  // Людей сотни: пока не ищут и не отобрали, списка нет
  const idle = users && !word && chip === "all";
  const groups = state.groups.filter((g) => has(g.name));
  const people = idle ? [] : pool.filter((u) => tests[chip](u) && has(u.login, u.name, u.email));
  const found: readonly { id: string }[] = users ? people : groups;
  const picked = users ? value.userIds : value.groupIds;
  const put = (ids: readonly string[]) => onChange(users ? { userIds: ids } : { groupIds: ids });
  const all = found.length > 0 && found.every((x) => picked.includes(x.id));
  const pickAll = () => {
    const ids = found.map((x) => x.id);
    put(all ? picked.filter((id) => !ids.includes(id)) : [...new Set([...picked, ...ids])]);
  };
  const tab = (on: boolean, label: string, n: number, chosen: number) => (
    <button
      type="button"
      className={on === users ? "acc-filt on" : "acc-filt"}
      aria-pressed={on === users}
      onClick={() => {
        setUsers(on);
        setQ("");
      }}
    >
      {label} <b>{n}</b>
      {chosen > 0 && (
        <>
          {` · ${t("access.who.chosen")} `}
          <b>{chosen}</b>
        </>
      )}
    </button>
  );
  const check = (id: string) => (
    <input type="checkbox" checked={picked.includes(id)} onChange={(e) => put(toggle(picked, id, e.target.checked))} />
  );
  const empty = users
    ? idle
      ? t("access.who.type")
      : t("common.nothing")
    : t(state.groups.length ? "common.nothing" : "access.noUserGroups");
  return (
    <div className="wz-cols" style={{ marginBlockStart: 12 }}>
      <div className="wz-col wz-col-fill">
        {groupsOn && (
          <div className="acc-filts" style={{ margin: "0 0 8px" }}>
            {tab(false, t("access.groups"), state.groups.length, value.groupIds.length)}
            {tab(true, t("access.users"), pool.length, value.userIds.length)}
          </div>
        )}
        <PickSearch
          value={q}
          placeholder={t(users ? "access.user.findPick" : "access.groupNameHint")}
          onChange={setQ}
        />
        {users && (
          <div className="acc-filts" style={{ marginBlockEnd: 8 }}>
            {(Object.keys(tests) as Chip[]).map((id) => (
              <button
                key={id}
                type="button"
                className={id === chip ? "acc-filt on" : "acc-filt"}
                aria-pressed={id === chip}
                onClick={() => setChip(id)}
              >
                {labels[id]} <b>{pool.filter(tests[id]).length}</b>
              </button>
            ))}
          </div>
        )}
        <div className="acc-ad-h">
          <span className="sub">{!idle && t("access.found", { n: found.length })}</span>
          {found.length > 0 && (
            <button type="button" className="lk lk-act" onClick={pickAll}>
              {all ? t("access.pickNone") : t(users ? "access.pickFound" : "access.pickFoundAll", { n: found.length })}
            </button>
          )}
        </div>
        <div className="acc-ulist">
          {!found.length && <p className="sub">{empty}</p>}
          {users
            ? people.slice(0, MAX).map((u) => <UserLine key={u.id} user={u} who={value} check={check(u.id)} />)
            : groups.map((g) => <GroupLine key={g.id} group={g} check={check(g.id)} />)}
          {users && people.length > MAX && (
            <p className="sub">{t("access.who.first", { n: MAX, total: people.length })}</p>
          )}
        </div>
        <div className="fld-err" />
      </div>
      <div className="wz-col">
        <div className="wsec">{t("access.who.chosenTitle")}</div>
        <Chosen
          value={value}
          onChange={onChange}
          onShowUsers={() => {
            setUsers(true);
            setChip("picked");
            setQ("");
          }}
        />
        {children}
      </div>
    </div>
  );
}
const MAX = 200;

/** Поиск над списком людей с галочками. */
export function PickSearch(props: { value: string; placeholder: string; onChange: (q: string) => void }) {
  const { value, placeholder, onChange } = props;
  return (
    <div className="sq lst-sq" style={{ margin: "0 0 8px" }}>
      <span className="sq-lead">
        <Icon name="search" size={16} />
      </span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function GroupLine({ group, check }: { group: UserGroup; check: ReactNode }) {
  const t = useT();
  const date = useDate();
  const { state } = useAccess();
  const about = [
    t("access.nUsers", { n: group.memberIds.length }),
    group.roleIds.map((id) => roleOf(state, id)?.name ?? id).join(", ") || t("access.who.noRoles"),
    group.rolesUntil && t("access.who.rolesUntil", { date: date(group.rolesUntil) }),
  ];
  return (
    <label className="acc-chk">
      {check}{" "}
      <span>
        {group.name}
        {group.source && <Ldap />} <span className="sub">{`— ${about.filter(Boolean).join(" · ")}`}</span>
      </span>
    </label>
  );
}
const Ldap = () => (
  <>
    {" "}
    <span className="acc-chip sm">{"LDAP"}</span>
  </>
);
/** Человек с галочкой. who — чьи группы уже дадут ему роль. */
export function UserLine({ user, who, check }: { user: User; who?: Who; check: ReactNode }) {
  const t = useT();
  const { state } = useAccess();
  const via = who?.groupIds.map((id) => groupOf(state, id)).find((g) => g?.memberIds.includes(user.id));
  const roles = allRoleIds(state, user).map((id) => roleOf(state, id)?.name ?? id);
  const about = [user.name, roles.join(", "), via && t("access.who.via", { name: via.name })];
  return (
    <label className="acc-chk">
      {check}{" "}
      <span>
        {user.login}
        {user.catalogId && <Ldap />} <span className="sub">{`— ${about.filter((x, i) => x || !i).join(" · ")}`}</span>
      </span>
    </label>
  );
}

const CHIPS = 10;
function Chosen({ value, onChange, onShowUsers }: Omit<Props, "children"> & { onShowUsers: () => void }) {
  const t = useT();
  const rich = useRich();
  const { state } = useAccess();
  const { groupIds, userIds } = value;
  const cross = (title: string, label: string, onClick: () => void) => (
    <button type="button" className="x" title={title} aria-label={label} onClick={onClick}>
      <Icon name="x" size={12} />
    </button>
  );
  const drop = (name: string, patch: Partial<Who>) =>
    cross(t("access.drop"), t("access.who.drop", { name }), () => onChange(patch));
  if (!groupIds.length && !userIds.length)
    return (
      <div className="acc-pk-sel">
        <span className="sub">{t("access.who.noOne")}</span>
      </div>
    );
  return (
    <div className="acc-pk-sel">
      {groupIds.map((id) => {
        const group = groupOf(state, id);
        return (
          <span key={id} className="acc-chip ug" title={t("access.who.groupTip")}>
            <small>{t("access.groupLower")}</small> {group?.name} <small>{group?.memberIds.length}</small>
            {drop(group?.name ?? id, { groupIds: toggle(groupIds, id, false) })}
          </span>
        );
      })}
      {userIds.length > CHIPS ? (
        <span className="acc-chip">
          <button type="button" className="lk" onClick={onShowUsers}>
            {t("access.who.personally", { n: userIds.length })}
          </button>
          {cross(t("access.who.dropAll"), t("access.who.dropAll"), () => onChange({ userIds: [] }))}
        </span>
      ) : (
        userIds.map((id) => {
          const login = userOf(state, id)?.login ?? id;
          return (
            <span key={id} className="acc-chip">
              {login}
              {drop(login, { userIds: toggle(userIds, id, false) })}
            </span>
          );
        })
      )}
      <span className="acc-pk-tot">
        {rich("access.who.totalB", { n: receivers(state, value) })}
        {" · "}
        <button type="button" className="lk lk-act" onClick={() => onChange({ groupIds: [], userIds: [] })}>
          {t("access.who.clear")}
        </button>
      </span>
    </div>
  );
}
