// ── Право запускать правило вручную ──
import { useQuery } from "@tanstack/react-query";
import { listAccessGroups, listAccessUsers, listRoleObjects } from "../../core/api/gen/contract";
import type { RoleRow } from "../../core/api/gen/contract.schemas";
import { meQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allPages } from "../../core/units/queries";
import { useRoles } from "./queries";

// Класс доступа правил и уровень «Выполнение» (контракт 0.79.0, запрос ngp 154757Z)
export const RULE_CLASS = "macro";
export const RUN = "FULL";

/** Может ли человек с этими ролями запустить правило вручную: «Администратор» — всегда, иначе хоть одна роль
 *  с «Выполнением» на правило — своим исключением, а без него — умолчанием роли. own: роль → уровень исключения. */
export function mayRun(roles: readonly RoleRow[], own: Partial<Record<string, string>>): boolean {
  return roles.some((r) => r.global.unr || (own[r.id] ?? r.kindAccess[RULE_CLASS]) === RUN);
}

/** Исключения ролей для правила: роль → уровень. */
export async function ownLevels(ruleId: string, roleIds: readonly string[]): Promise<Partial<Record<string, string>>> {
  const rows = await Promise.all(
    roleIds.map(async (id) => {
      const objects = await allPages((page) => listRoleObjects(id, { limit: 1000, ...page }));
      return [id, objects.find((o) => o.objectId === `${RULE_CLASS}:${ruleId}`)?.levels[RULE_CLASS]] as const;
    }),
  );
  return Object.fromEntries(rows.flatMap(([id, level]) => (typeof level === "string" ? [[id, level]] : [])));
}

/** Роли того, кто вошёл: свои и через группы. null — система их не отдаёт. */
export function useMyRoleIds(): readonly string[] | null {
  const { can } = useSystem();
  const me = useQuery(meQuery).data;
  const known = can("listAccessUsers") && !!me;
  const { data } = useQuery({
    queryKey: ["access", "myRoles", me?.userId ?? null],
    enabled: known,
    queryFn: async () => {
      const users = await allPages((page) => listAccessUsers({ limit: 1000, q: me?.login ?? "", ...page }));
      const user = users.find((u) => u.id === me?.userId);
      if (!user) return null;
      const groups = can("listAccessGroups")
        ? await allPages((page) => listAccessGroups({ limit: 1000, ...page }))
        : [];
      return [
        ...new Set([...user.roleIds, ...groups.filter((g) => g.memberIds.includes(user.id)).flatMap((g) => g.roleIds)]),
      ];
    },
  });
  return known ? (data ?? null) : null;
}

/** Можно ли запустить правило вручную. true — пока неизвестно или система права не отдаёт: тогда решит сервер (403). */
export function useMayRun(ruleId: string): boolean {
  const { can } = useSystem();
  const mine = useMyRoleIds();
  const roles = useRoles().filter((r) => mine?.includes(r.id));
  const special = roles.filter((r) => r.objectAccessCount > 0).map((r) => r.id);
  const known = can("getAccess") && can("listRoleObjects") && mine !== null && roles.length > 0;
  const { data: own } = useQuery({
    queryKey: ["access", "ruleRunners", ruleId, special],
    enabled: known,
    queryFn: () => ownLevels(ruleId, special),
  });
  return !known || !own || mayRun(roles, own);
}
