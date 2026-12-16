import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { scheduleDelete } from "../../core/deletion/deletion";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { deleteGroup, deleteUsers, type Change } from "./edits";
import { lossOf } from "./loss";
import { roleOf, userOf, type AccessRole, type User, type UserGroup } from "./model";
import { deletable, deleteRoles, leftBare, losers, unguarded } from "./roleDelete";
import { useRich } from "./useRich";
import { someOf } from "./words";
import { useWords } from "./useWords";
import "./role.css";

/** Почему роль удалить нельзя. null — можно. */
export function useKeepReason() {
  const t = useT();
  const { isMine, state, myId } = useAccess();
  // Роль, которую взяли себе в черновике, — тоже своя
  return (role: AccessRole) =>
    role.global.unr
      ? t("access.role.delete.builtin")
      : isMine(role.id) || !deletable(state, [role.id], myId).length
        ? t("access.role.delete.mine")
        : null;
}

const NAMED = 5;
/**
 * Удалить роли одной правкой: кто что потеряет и что сделать с теми, у кого других ролей нет. Решение принимает
 * человек, по умолчанию пользователи остаются. Потом — отсчёт с «Отменить», после него изменение уходит в черновик.
 */
export function DeleteRoles({ roles, onClose }: { roles: readonly AccessRole[]; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const { state, myId, change } = useAccess();
  const reasonOf = useKeepReason();
  const group = useId();
  const [withUsers, setWithUsers] = useState(false);
  const quoted = (list: readonly AccessRole[], max?: number) =>
    someOf(
      list.map((r) => t("access.role.schedule.named", { name: r.name })),
      words,
      max,
    );
  const ids = roles.map((r) => r.id);
  const bare = leftBare(state, ids, myId);
  const open = unguarded(state, ids);
  const users = withUsers ? bare.map((u) => u.id) : [];
  const synced = withUsers ? bare.filter((u) => u.catalogId).length : 0;
  const one = roles.length === 1 && roles[0];
  const commit = () => {
    let after = state;
    const done = change((s) => {
      after = deleteRoles(ids, users, myId)(s);
      return after;
    });
    if (!done) return;
    const left = roles.filter((r) => roleOf(after, r.id));
    if (left.length) toast(t("access.role.delete.skipped", { n: left.length, list: quoted(left, NAMED) }));
    const kept = users.filter((id) => userOf(after, id)).length;
    if (kept) toast(t("access.role.delete.kept", { n: kept }));
  };
  const choice = (on: boolean, text: string) => (
    <label className="acc-chk">
      <input type="radio" name={group} checked={withUsers === on} onChange={() => setWithUsers(on)} /> {text}
    </label>
  );
  return (
    <Confirm
      title={t("access.role.delete.ask", { n: roles.length })}
      action={t("delete.action")}
      danger
      off={roles.map(reasonOf).find((x) => x !== null) ?? undefined}
      count={roles.length + users.length}
      countText={t(users.length ? "access.role.delete.countUsers" : "access.role.delete.count")}
      warn={open.length ? t("access.role.delete.boss", { n: open.length, list: quoted(open, NAMED) }) : undefined}
      onClose={onClose}
      onConfirm={() =>
        scheduleDelete(
          [...ids, ...users],
          one && !users.length
            ? t("access.roleTitle", { name: one.name })
            : t("access.role.delete.label", { roles: ids.length, users: users.length }),
          commit,
        )
      }
    >
      <div className="role-del">
        <p>{quoted(roles, NAMED)}</p>
        <p>{t("access.role.delete.lose", { users: losers(state, ids).length, roles: roles.length })}</p>
        {bare.length > 0 && (
          <>
            <p>
              {t("access.role.delete.bare", {
                n: bare.length,
                list: someOf(
                  bare.map((u) => u.login),
                  words,
                  NAMED,
                ),
              })}
            </p>
            <div className="role-del-what" role="radiogroup" aria-label={t("access.role.delete.what")}>
              {choice(false, t("access.role.delete.keep"))}
              {choice(true, t("access.role.delete.users"))}
            </div>
            {synced > 0 && <p className="sub">{t("access.role.delete.ldap", { n: synced })}</p>}
          </>
        )}
        <p className="sub">{t("access.role.delete.draft")}</p>
      </div>
    </Confirm>
  );
}
export const DeleteRole = ({ role, onClose }: { role: AccessRole; onClose: () => void }) => (
  <DeleteRoles roles={[role]} onClose={onClose} />
);

/** Удаление в черновик: вопрос с вводом числа, потом отсчёт с «Отменить». */
export function DeleteUser({ user, onClose }: { user: User; onClose: () => void }) {
  const t = useT();
  const { change } = useAccess();
  return (
    <Confirm
      title={t("access.deleteUserAsk")}
      action={t("delete.action")}
      danger
      count={1}
      onClose={onClose}
      onConfirm={() =>
        scheduleDelete([user.id], user.login, () => {
          change(deleteUsers([user.id]));
        })
      }
    >
      {t("access.deleteUserNote", { login: user.login, name: user.name })}
    </Confirm>
  );
}
/** Встроенного пользователя окно не удаляет и называет. */
export function DeleteUsers({ users: picked, onClose }: { users: readonly User[]; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const { change } = useAccess();
  const users = picked.filter((u) => !u.builtin);
  const builtin = picked.find((u) => u.builtin);
  const ids = users.map((u) => u.id);
  const label = t("access.nUsers", { n: ids.length });
  return (
    <Confirm
      title={t("access.deleteUsersAsk", { n: ids.length })}
      action={t("delete.action")}
      danger
      count={ids.length}
      onClose={onClose}
      onConfirm={() =>
        scheduleDelete(ids, users.length === 1 && users[0] ? users[0].login : label, () => {
          if (change(deleteUsers(ids))) toast(t("access.deletedUsers", { n: ids.length }));
        })
      }
    >
      <p>
        {someOf(
          users.map((u) => u.login),
          words,
          5,
        )}
      </p>
      {builtin && <p>{t("access.builtin.skipped", { login: builtin.login })}</p>}
      <p className="sub">{t("access.deleteUsersNote")}</p>
    </Confirm>
  );
}

export function DeleteGroup({ group, onClose }: { group: UserGroup; onClose: () => void }) {
  const t = useT();
  const { change, myId } = useAccess();
  const key = group.source ? "disconnect" : "deleteGroup";
  return (
    <Confirm
      title={t(`access.${key}Ask`)}
      action={group.source ? t("access.disconnect") : t("delete.action")}
      danger
      count={1}
      onClose={onClose}
      onConfirm={() =>
        scheduleDelete([group.id], t("access.groupNamed", { name: group.name }), () => {
          if (change(deleteGroup(group.id, myId))) toast(t(`access.${key}Done`, { name: group.name }));
        })
      }
    >
      <p>{t(`access.${key}Note`, { name: group.name, n: group.memberIds.length })}</p>
      <Loss of={deleteGroup(group.id, myId)} />
      <p className="sub">{t("access.willDraft")}</p>
    </Confirm>
  );
}

/** Что потеряют люди от правки. */
export function Loss({ of }: { of: Change }) {
  const t = useT();
  const { state, today } = useAccess();
  const rich = useRich();
  const { users, roles, noSignIn, removed, orphans } = lossOf(state, of(state), today);
  const list = roles.map(([id, n]) => t("access.lossRole", { name: roleOf(state, id)?.name ?? id, n })).join(", ");
  if (!users && !noSignIn && !removed && !orphans) return <p className="sub">{t("access.lossNone")}</p>;
  return (
    <>
      {users > 0 && <p>{t("access.lossRoles", { n: users, list })}</p>}
      {noSignIn > 0 && <p>{rich("access.lossLogin", { n: noSignIn })}</p>}
      {removed > 0 && <p>{t("access.lossUsers", { n: removed })}</p>}
      {orphans > 0 && <p>{t("access.lossOrphans", { n: orphans })}</p>}
    </>
  );
}
