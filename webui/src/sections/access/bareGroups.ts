import { withoutGone } from "./merge";
import { groupOf, roleOf, userOf, type AccessState, type UserGroup } from "./model";

/** Группы каталога, которые черновик оставляет без ролей: новые и те, у которых роли сняли. */
export const bareGroups = (server: AccessState, state: AccessState): UserGroup[] =>
  state.groups.filter((g) => {
    if (!g.source || g.roleIds.length) return false;
    const was = groupOf(server, g.id);
    // Роли группы удалили целиком — вернуть их группе нельзя, и спрашивать не о чем
    return !was || was.roleIds.some((id) => roleOf(state, id));
  });

/** Черновик без этих групп: новая группа не уходит вместе с теми, кого она завела; у прежней роли остаются. */
export function withoutBare(server: AccessState, state: AccessState, bare: readonly UserGroup[]): AccessState {
  const ids = new Set(bare.map((g) => g.id));
  const fresh = new Set(bare.filter((g) => !groupOf(server, g.id)).map((g) => g.id));
  // Человек состоит и в другой новой группе — он уходит с ней
  const other = new Map(
    state.groups.filter((g) => !ids.has(g.id)).flatMap((g) => g.memberIds.map((id) => [id, g.id] as const)),
  );
  return withoutGone({
    ...state,
    users: state.users.flatMap((u) => {
      if (!fresh.has(u.syncedGroupId ?? "") || userOf(server, u.id)) return [u];
      const syncedGroupId = other.get(u.id);
      return syncedGroupId ? [{ ...u, syncedGroupId }] : [];
    }),
    groups: state.groups.flatMap((g) => {
      if (!ids.has(g.id)) return [g];
      const was = groupOf(server, g.id);
      return was ? [{ ...g, roleIds: was.roleIds, rolesUntil: was.rolesUntil }] : [];
    }),
  });
}
