import { combine, isVisible, rank, roleLevel, type Target, type World } from "./levels";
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
  /** У скольких видимых объектов уровень вырастет и снизится */
  up: number;
  down: number;
}

/** Объекты, где итог не ниже порога показа, и уровень каждого класса числом. */
type Sight = ReadonlyMap<string, readonly number[]>;
/** Что увидит человек. У одинаковых наборов ролей ответ один. */
function createSight(world: World, state: AccessState, targets: readonly Target[]) {
  const known = new Map<string, Sight>();
  return (user: User): Sight => {
    const roles = activeRoles(state, user, world.today);
    const key = roles
      .map((r) => r.id)
      .sort()
      .join();
    const ready = known.get(key);
    if (ready) return ready;
    const { rules, folders } = world;
    const seen: [string, number[]][] = [];
    for (const target of roles.length ? targets : []) {
      const level = (cls: string) =>
        combine(
          rules,
          cls,
          roles.map((role) => ({ role, ...roleLevel(rules, folders, role, target, cls) })),
        ).level;
      const [main = "", ...rest] = target.classes;
      const first = level(main);
      if (isVisible(rules, main, first))
        seen.push([target.id, [rank(rules, main, first), ...rest.map((c) => rank(rules, c, level(c)))]]);
    }
    const sight = new Map(seen);
    known.set(key, sight);
    return sight;
  };
}

/** Последствия черновика для людей. */
export function impactOf(world: World, from: AccessState, to: AccessState, targets: readonly Target[]): Impact[] {
  const before = createSight(world, from, targets);
  const after = createSight(world, to, targets);
  const nothing: Sight = new Map();
  const here = to.users.flatMap((user): Impact[] => {
    const was = userOf(from, user.id);
    const wasIn = !!was && canSignIn(from, was, world.today);
    const isIn = canSignIn(to, user, world.today);
    const a = was ? before(was) : nothing;
    const b = after(user);
    const out = wasIn && !isIn;
    // Кто потерял вход, тому уже всё равно, что он видит
    const lose = out || a === b ? 0 : [...a.keys()].filter((id) => !b.has(id)).length;
    const gain = !isIn || a === b ? 0 : [...b.keys()].filter((id) => !a.has(id)).length;
    const came = !wasIn && isIn;
    // Кто только что получил вход, тому все объекты новые
    const both =
      a === b || out || came ? [] : [...b].flatMap(([id, now]) => (a.has(id) ? [[a.get(id) ?? [], now]] : []));
    const moved = (sign: 1 | -1) =>
      both.filter(([then = [], now = []]) => now.some((x, i) => Math.sign(x - (then[i] ?? x)) === sign)).length;
    const [up, down] = [moved(1), moved(-1)];
    return out || came || lose || gain || up || down
      ? [{ user, deleted: false, out, in: came, lose, gain, up, down }]
      : [];
  });
  const gone = from.users
    .filter((u) => !userOf(to, u.id))
    .map((user) => ({
      user,
      deleted: true,
      out: canSignIn(from, user, world.today),
      in: false,
      lose: 0,
      gain: 0,
      up: 0,
      down: 0,
    }));
  return [...here, ...gone];
}
