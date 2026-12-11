import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import type { AccessUser, ReferenceAccess, RoleRow, UserGroup } from "../../core/api/gen/contract.schemas";
import { matches } from "../../ui/pages";

// ── «Поднять тревогу»: кто увидит тревогу ──
// Тревогу видит пользователь, у роли которого есть право на тревоги и камера тревоги видна (RoleGlobal.alert, visibleFrom.cam).
// Уровень роли на камеру — как во вкладке «Доступ» камеры (cards/vms.camera/access/levels.ts): исключение объекта, затем папки,
// затем право по умолчанию. Раздел не видит карточку, поэтому расчёт здесь свой (docs/react-decisions.md, «Перенос правок
// Максима — тревога»)

const CLASS = "cam";
type Levels = Pick<ReferenceAccess, "levels" | "joins" | "visibleFrom">;
const order = (ref: Levels) => ref.levels[CLASS] ?? [];
const rank = (ref: Levels, level: string | undefined) => (level ? order(ref).indexOf(level) : -1);

function join(ref: Levels, values: readonly string[]): string {
  const all = new Set(values);
  for (const j of ref.joins ?? []) if (j.kind === CLASS && j.levels.every((v) => all.has(v))) all.add(j.level);
  return [...all].sort((a, b) => rank(ref, b) - rank(ref, a))[0] ?? order(ref)[0] ?? "";
}

/** Где лежит камера: цепочки папок от своей до домена; exceptions — исключения ролей для самой камеры. */
export interface AlarmPlace {
  chains: string[][];
  exceptions: ReadonlyMap<string, string>;
}

function camLevel(ref: Levels, role: RoleRow, place: AlarmPlace): string {
  if (role.global.unr) return order(ref).at(-1) ?? "";
  const own = place.exceptions.get(role.id);
  if (own) return own;
  const hits = place.chains.flatMap((chain) => {
    const at = chain.find((id) => role.folderAccess[id]?.[CLASS]);
    const level = at === undefined ? undefined : role.folderAccess[at]?.[CLASS];
    return level ? [level] : [];
  });
  return hits.length ? join(ref, hits) : (role.kindAccess[CLASS] ?? order(ref)[0] ?? "");
}

export interface WhoRole {
  id: string;
  name: string;
}
export interface WhoUser {
  login: string;
  name: string;
  /** Действующие роли: личные и ролей групп, без истёкших */
  roleIds: string[];
}

/** У роли есть право на тревоги (RoleGlobal.alert) */
export const hasAlert = (r: Pick<RoleRow, "global">) =>
  r.global.unr || (!!r.global.alert && r.global.alert !== "FORBID");

export interface Audience {
  /** Роли с правом на тревоги, которым видна камера */
  roles: WhoRole[];
  /** Их включённые пользователи */
  users: WhoUser[];
  /** Роли, которые видят камеру без права на тревоги */
  camNo: WhoRole[];
  /** Роли с правом на тревоги, которым камера закрыта */
  alNo: WhoRole[];
  /** Включённых пользователей, которые видят камеру (с правом на тревоги и без) */
  seeCamera: number;
}

/** Роли, которые видят камеру и тревоги, и включённые пользователи этих ролей — по порядку сервера. */
export function alarmAudience(
  ref: Levels,
  roles: readonly RoleRow[],
  users: readonly AccessUser[],
  groups: readonly UserGroup[],
  place: AlarmPlace,
  today: string,
): Audience {
  const alert = roles.filter(hasAlert);
  const visible = rank(ref, ref.visibleFrom[CLASS]);
  const sees = (r: RoleRow) => rank(ref, camLevel(ref, r, place)) >= visible;
  const see = alert.filter(sees);
  const ids = new Set(see.map((r) => r.id));
  const camera = new Set(roles.filter(sees).map((r) => r.id));
  let seeCamera = 0;
  const alive = (until: string | null | undefined) => !until || until >= today;
  const people = users.flatMap((u) => {
    if (!u.enabled || (u.expiresDate && u.expiresDate < today)) return [];
    const own = u.roleIds.filter((id) => alive(u.roleUntil[id]));
    const byGroups = groups.filter((g) => g.memberIds.includes(u.id) && alive(g.rolesUntil)).flatMap((g) => g.roleIds);
    const roleIds = [...new Set([...own, ...byGroups])];
    if (roleIds.some((id) => camera.has(id))) seeCamera++;
    return roleIds.some((id) => ids.has(id)) ? [{ login: u.login, name: u.name, roleIds }] : [];
  });
  const named = (list: readonly RoleRow[]) => list.map((r) => ({ id: r.id, name: r.name }));
  return {
    roles: named(see),
    users: people,
    camNo: named(roles.filter((r) => !hasAlert(r) && sees(r))),
    alNo: named(alert.filter((r) => !sees(r))),
    seeCamera,
  };
}

export interface WhoGroup {
  role: WhoRole;
  users: { user: WhoUser; hit: boolean }[];
  /** Совпало с запросом */
  hits: number;
}
/** Группы по ролям и итог поиска: человек с несколькими ролями стоит в каждой своей группе, в итоге считается один раз. */
export function whoGroups(roles: readonly WhoRole[], users: readonly WhoUser[], q: string) {
  const groups: WhoGroup[] = roles
    .map((role) => {
      const mine = users
        .filter((u) => u.roleIds.includes(role.id))
        .map((user) => ({ user, hit: matches(q, `${user.login} ${user.name}`) }));
      return { role, users: mine, hits: mine.filter((u) => u.hit).length };
    })
    .filter((g) => g.users.length);
  const all = new Set(groups.flatMap((g) => g.users.map((u) => u.user.login)));
  const seen = new Set(groups.flatMap((g) => g.users.filter((u) => u.hit).map((u) => u.user.login)));
  const sum = groups.reduce((n, g) => n + g.users.length, 0);
  return { groups, all: all.size, seen: seen.size, multi: sum > all.size };
}

// Раскрытый список, запрос и раскрытые роли помнятся по камере: перерисовка карточки правила их не сбрасывает
interface WhoView {
  /** Камера, у которой раскрыт список; один список за раз */
  open: string;
  q: Readonly<Record<string, string>>;
  /** «камера:роль» — роли, раскрытые человеком */
  roles: ReadonlySet<string>;
  /** При поиске: роли, которые человек раскрыл или свернул после последней буквы. Следующая буква их сбрасывает */
  flip: ReadonlySet<string>;
}
const whoView = createStore<WhoView>(() => ({ open: "", q: {}, roles: new Set(), flip: new Set() }));
export const useWhoView = <T>(pick: (s: WhoView) => T) => useStore(whoView, pick);
export const toggleWhoList = (camera: string) => whoView.setState((s) => ({ open: s.open === camera ? "" : camera }));
export const findWho = (camera: string, q: string) =>
  whoView.setState((s) => ({ q: { ...s.q, [camera]: q }, flip: new Set() }));
const flipped = (set: ReadonlySet<string>, key: string) => {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
};
/** Раскрыть или свернуть роль; open — как она будет показана. */
export function toggleWhoRole(key: string, open: boolean, asked: boolean) {
  whoView.setState((s) => {
    const roles = new Set(s.roles);
    if (open) roles.add(key);
    else roles.delete(key);
    return asked ? { roles, flip: flipped(s.flip, key) } : { roles };
  });
}
/** Показана ли роль: без запроса — раскрыта человеком или единственная; с запросом — есть совпадения, если её не трогали. */
export function whoRoleOpen(
  s: Pick<WhoView, "roles" | "flip">,
  key: string,
  asked: boolean,
  only: boolean,
  hits: number,
) {
  if (asked) return hits > 0 !== s.flip.has(key);
  return only || s.roles.has(key);
}
