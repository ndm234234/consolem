import type { Change } from "./edits";
import { withoutGone } from "./merge";
import { userOf, type AccessRole, type AccessState, type User } from "./model";
import { allRoleIds, holders } from "./people";

/** Кто потеряет права этих ролей: роль назначена лично или через группу. */
export const losers = (state: AccessState, roleIds: readonly string[]) => {
  const ids = new Set(roleIds.flatMap((id) => holders(state, id).map((u) => u.id)));
  return state.users.filter((u) => ids.has(u.id));
};
/**
 * У кого после удаления ролей не останется ни одной: ни личной, ни через группу. Роль с прошедшим сроком — тоже роль:
 * её срок могут продлить. Того, кто удаляет, в списке нет никогда.
 */
export function leftBare(state: AccessState, roleIds: readonly string[], myId: string): User[] {
  const gone = new Set(roleIds);
  return losers(state, roleIds).filter((u) => u.id !== myId && allRoleIds(state, u).every((id) => gone.has(id)));
}
/** Роли, с которых удаление снимет подтверждение входа и экспорта: его давали удаляемые. */
export const unguarded = (state: AccessState, roleIds: readonly string[]): AccessRole[] =>
  state.roles.filter(
    ({ id, supervision: s }) =>
      !roleIds.includes(id) && !!s.roleId && roleIds.includes(s.roleId) && (s.login || s.export),
  );

/** Какие из ролей можно удалить сейчас: не встроенные и не свои. */
export function deletable(state: AccessState, roleIds: readonly string[], myId: string): string[] {
  const me = userOf(state, myId);
  const mine = me ? allRoleIds(state, me) : [];
  return state.roles.filter((r) => roleIds.includes(r.id) && !r.global.unr && !mine.includes(r.id)).map((r) => r.id);
}
/**
 * Удалить роли одной правкой, а вместе с ними — названных людей. Судит по тому, что есть сейчас, а не когда
 * спрашивали: человек, у которого тем временем появилась другая роль, остаётся; кого в вопросе не назвали — тоже.
 */
export const deleteRoles =
  (roleIds: readonly string[], userIds: readonly string[], myId: string): Change =>
  (s) => {
    const gone = deletable(s, roleIds, myId);
    if (!gone.length) return s;
    const bare = new Set(leftBare(s, gone, myId).map((u) => u.id));
    return withoutGone({
      ...s,
      roles: s.roles.filter((r) => !gone.includes(r.id)),
      users: s.users.filter((u) => !(bare.has(u.id) && userIds.includes(u.id))),
    });
  };
