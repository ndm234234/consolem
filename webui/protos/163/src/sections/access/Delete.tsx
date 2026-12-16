import { useT } from "../../core/i18n/I18n";
import { scheduleDelete } from "../../core/deletion/deletion";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { deleteGroup, deleteRole, deleteUsers, type Change } from "./edits";
import { lossOf } from "./loss";
import { roleOf, type AccessRole, type User, type UserGroup } from "./model";
import { holders } from "./people";
import { useRich } from "./useRich";
import { someOf } from "./words";
import { useWords } from "./useWords";

/** Удаление в черновик: вопрос с вводом числа, потом отсчёт с «Отменить». */
export function DeleteRole({ role, onClose }: { role: AccessRole; onClose: () => void }) {
  const t = useT();
  const { state, change } = useAccess();
  return (
    <Confirm
      title={t("access.deleteRoleAsk")}
      action={t("delete.action")}
      danger
      count={1}
      onClose={onClose}
      onConfirm={() =>
        scheduleDelete([role.id], t("access.roleTitle", { name: role.name }), () => {
          change(deleteRole(role.id));
        })
      }
    >
      {t("access.deleteRoleNote", { name: role.name, n: holders(state, role.id).length })}
    </Confirm>
  );
}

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
export function DeleteUsers({ users, onClose }: { users: readonly User[]; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const { change } = useAccess();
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
