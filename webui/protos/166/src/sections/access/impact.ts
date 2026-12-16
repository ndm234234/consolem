import { combine, isVisible, roleLevel, type Target, type World } from "./levels";
import { userOf, type AccessState, type User } from "./model";
import { activeRoles, canSignIn } from "./people";

export interface Impact {
  user: User;
  /** Учётной записи не станет */
  deleted: boolean;
  /** Потеряет вход */
  out: boolean;
  /** Получит вход */
  in: boolean;
  /** Сколько объектов перестанет и начнёт видеть */
  lose: number;
  gain: number;
}

/** Что увидит человек: объекты, где итог не ниже порога показа. У одинаковых наборов ролей ответ один. */
function createSight(world: World, state: AccessState, targets: readonly Target[]) {
  const known = new Map<string, ReadonlySet<string>>();
  return (user: User): ReadonlySet<string> => {
    const roles = activeRoles(state, user, world.today);
    const key = roles
      .map((r) => r.id)
      .sort()
      .join();
    const ready = known.get(key);
    if (ready) return ready;
    const { rules, folders } = world;
    const seen = targets.filter((target) => {
      const cls = target.classes[0] ?? "";
      const parts = roles.map((role) => ({ role, ...roleLevel(rules, folders, role, target, cls) }));
      return parts.length > 0 && isVisible(rules, cls, combine(rules, cls, parts).level);
    });
    const ids = new Set(seen.map((x) => x.id));
    known.set(key, ids);
    return ids;
  };
}

/** Последствия черновика для людей. */
export function impactOf(world: World, from: AccessState, to: AccessState, targets: readonly Target[]): Impact[] {
  const before = createSight(world, from, targets);
  const after = createSight(world, to, targets);
  const nothing: ReadonlySet<string> = new Set();
  const here = to.users.flatMap((user): Impact[] => {
    const was = userOf(from, user.id);
    const wasIn = !!was && canSignIn(from, was, world.today);
    const isIn = canSignIn(to, user, world.today);
    const a = was ? before(was) : nothing;
    const b = after(user);
    const out = wasIn && !isIn;
    // Кто потерял вход, тому уже всё равно, что он видит
    const lose = out || a === b ? 0 : [...a].filter((id) => !b.has(id)).length;
    const gain = !isIn || a === b ? 0 : [...b].filter((id) => !a.has(id)).length;
    const came = !wasIn && isIn;
    return out || came || lose || gain ? [{ user, deleted: false, out, in: came, lose, gain }] : [];
  });
  const gone = from.users
    .filter((u) => !userOf(to, u.id))
    .map((user) => ({ user, deleted: true, out: canSignIn(from, user, world.today), in: false, lose: 0, gain: 0 }));
  return [...here, ...gone];
}
