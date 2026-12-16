import { assign, patchUsers, together, without, type Change } from "./edits";
import { withoutGone } from "./merge";
import { roleOf, userOf, type AccessState, type User } from "./model";
import { allRoleIds } from "./people";

/** Встроенного администратора с его роли не снимают: система осталась бы без последнего входа. */
export const isFixed = (state: AccessState, user: User, roleId: string) =>
  !!user.builtin && !!roleOf(state, roleId)?.global.unr;

/** Снять личные назначения ролей. Роль встроенного администратора остаётся. */
export const takeRoles =
  (ids: readonly string[], roleIds: readonly string[]): Change =>
  (s) =>
    patchUsers(ids, (u) => {
      const gone = roleIds.filter((id) => u.roleIds.includes(id) && !isFixed(s, u, id));
      return {
        roleIds: u.roleIds.filter((id) => !gone.includes(id)),
        roleUntil: gone.reduce((map, id) => without(map, id), u.roleUntil),
      };
    })(s);

/** Кого из ids правка задела: роль назначена лично, и снять её можно. */
export const holdersOf = (state: AccessState, ids: readonly string[], roleIds: readonly string[]) =>
  ids.flatMap((id) => {
    const user = userOf(state, id);
    return user && roleIds.some((r) => user.roleIds.includes(r) && !isFixed(state, user, r)) ? [user] : [];
  });

/**
 * У кого после снятия не останется ни одной роли: ни личной, ни через группу. Роль с прошедшим сроком — тоже роль:
 * срок могут продлить.
 */
export function bareAfter(state: AccessState, ids: readonly string[], roleIds: readonly string[]): User[] {
  const after = takeRoles(ids, roleIds)(state);
  return holdersOf(state, ids, roleIds).filter((u) => {
    const now = userOf(after, u.id);
    return !!now && !allRoleIds(after, now).length;
  });
}

/**
 * Снять роли и удалить тех, кто остался без ролей. Судит по тому, что есть сейчас, а не когда спрашивали: у кого тем
 * временем появилась другая роль, остаётся; кого в вопросе не назвали — тоже. Роль может появиться и позже, до
 * «Применить»: для этого черновик помнит, из-за каких ролей удаляют (rebase).
 */
export const takeAndDelete =
  (ids: readonly string[], roleIds: readonly string[], named: readonly string[]): Change =>
  (s) => {
    const dead = new Set(
      bareAfter(s, ids, roleIds)
        .filter((u) => named.includes(u.id))
        .map((u) => u.id),
    );
    const after = takeRoles(ids, roleIds)(s);
    const bare = { ...s.bare, ...Object.fromEntries([...dead].map((id) => [id, roleIds])) };
    return withoutGone({ ...after, users: after.users.filter((u) => !dead.has(u.id)), bare });
  };

/** Сменить роль тем, у кого она назначена лично. Срок прежней роли на новую не переходит. */
export const moveRole =
  (ids: readonly string[], from: string, to: string, until: string | null): Change =>
  (s) => {
    const who = holdersOf(s, ids, [from]).map((u) => u.id);
    return together(takeRoles(who, [from]), assign(who, to, until))(s);
  };

/** Пароль задал не администратор: сервер не даст назначить такому пользователю роль «Администратор». */
export const needsPassword = (state: AccessState, ids: readonly string[], roleIds: readonly string[]) =>
  roleIds.some((id) => roleOf(state, id)?.global.unr) &&
  ids.some((id) => {
    const u = userOf(state, id);
    return u?.passwordByAdmin === false && !u.password;
  });
