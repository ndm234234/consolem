import type { AccessHistoryWrite } from "../../core/api/gen/contract.schemas";
import { cellsOf, pairs } from "./changes";
import { groupPlan } from "./planGroups";
import { depthText } from "./depth";
import { allRoleIds, roleEnd } from "./people";
import { rightsChange } from "./planRights";
import { someOf, until, type PlanLine, type Words } from "./words";
import { sameEntry } from "./catalogLink";
import { linkOf } from "./logins";
import { catalogOf, equal, roleOf, userOf, type AccessRole, type AccessState, type User } from "./model";

/** Одинаковая правка у стольких людей — уже одна строка. */
const MANY = 5;
/** Столько объектов называет запись истории. Каждый объект отдельно — в истории ячеек (cellHistoryOf). */
const HISTORY_NAMES = 200;
const quoted = (name: string) => `«${name}»`;

/** Что запишет «Применить» — по строке на правку. */
export function planOf(from: AccessState, to: AccessState, w: Words): PlanLine[] {
  return [...rolePlan(from, to, w), ...userPlan(from, to, w), ...groupPlan(from, to, w)];
}

function rolePlan(from: AccessState, to: AccessState, w: Words): PlanLine[] {
  const { t } = w;
  const { added, changed, removed } = pairs(from.roles, to.roles);
  const cells = (was: AccessRole["folderAccess"], now: AccessRole["folderAccess"], none: string) => {
    const list = cellsOf(was, now, true).map((c) =>
      t("access.plan.cell", {
        place: w.place(c.key),
        cls: w.cls(c.cls).toLowerCase(),
        from: c.from ? w.level(c.cls, c.from) : none,
        to: c.to ? w.level(c.cls, c.to) : none,
      }),
    );
    const shown = list.slice(0, 3).join("; ");
    return list.length > 3 ? t("access.andMoreCells", { list: shown, n: list.length - 3 }) : shown;
  };
  // Один уровень дают многим объектам сразу: одинаковые изменения — вместе, и каждое названо
  const exceptions = (was: AccessRole["objectAccess"], now: AccessRole["objectAccess"]) => {
    const none = t("access.noException");
    const same = new Map<string, { cls: string; from: string; to: string; places: string[] }>();
    for (const c of cellsOf(was, now, true)) {
      const [before, after] = [c.from, c.to].map((code) => (code ? w.level(c.cls, code) : none));
      const key = JSON.stringify([c.cls, before, after]);
      const group = same.get(key) ?? { cls: c.cls, from: before ?? none, to: after ?? none, places: [] };
      group.places.push(w.place(c.key));
      same.set(key, group);
    }
    return (max?: number) =>
      [...same.values()]
        .map(({ cls, from: before, to: after, places }) =>
          t("access.obj.plan.same", {
            places: someOf(places.map(quoted), w, max),
            cls: w.cls(cls).toLowerCase(),
            from: before,
            to: after,
          }),
        )
        .join("; ");
  };
  const line = (r: AccessRole, text: string): PlanLine => ({ text, roleIds: [r.id] });
  return [
    ...added.flatMap((r) => {
      const name = r.name;
      const folders = Object.keys(r.folderAccess).length;
      const objects = Object.keys(r.objectAccess).length;
      const limits = limitsText(r, w);
      const defaults = r.global.unr ? undefined : w.defaults?.(r);
      return [
        line(r, t("access.plan.newRole", { card: cardText(r, to, w), rights: w.rights(r) })),
        ...(limits ? [line(r, t("access.role.plan.newLimits", { name, list: limits }))] : []),
        ...(defaults
          ? [
              line(
                r,
                defaults.length
                  ? t("access.obj.plan.defaults", { name, list: defaults.join("; ") })
                  : t("access.obj.plan.noDefaults", { name }),
              ),
            ]
          : []),
        ...(r.twoFactorRequired ? [line(r, t("tfaRule.plan.roleOn", { name }))] : []),
        ...(folders ? [line(r, t("access.plan.newRoleFolders", { name, n: folders }))] : []),
        ...(objects ? [line(r, t("access.plan.newRoleObjects", { name, n: objects }))] : []),
      ];
    }),
    ...changed.flatMap(({ from: a, to: b }) => {
      const name = b.name;
      const lines: PlanLine[] = [];
      // Запись, а не список: equal сравнивает списки без порядка
      const card = ({ name, comment, loginSchedule, scheduleId, supervision }: AccessRole) => ({
        name,
        comment,
        loginSchedule,
        scheduleId,
        supervision,
      });
      if (!equal(card(a), card(b))) {
        const changes = cardChange(a, b, from, to, w).join("; ");
        lines.push(
          line(
            b,
            changes
              ? t("access.role.plan.card", { name: a.name, changes })
              : t("access.plan.roleCard", { card: cardText(b, to, w) }),
          ),
        );
      }
      if (!a.twoFactorRequired !== !b.twoFactorRequired)
        lines.push(line(b, t(b.twoFactorRequired ? "tfaRule.plan.roleOn" : "tfaRule.plan.roleOff", { name })));
      const rights = rightsChange(a, b, w);
      if (rights.length) lines.push(line(b, t("access.plan.roleRights", { name, rights: rights.join("; ") })));
      const folders = cells(a.folderAccess, b.folderAccess, t("access.notSet"));
      if (folders) lines.push(line(b, t("access.plan.roleFolders", { name, cells: folders })));
      const objects = exceptions(a.objectAccess, b.objectAccess);
      const text = (max?: number) => t("access.plan.roleObjects", { name, cells: objects(max) });
      if (objects())
        lines.push({
          ...line(b, text()),
          ...(text() !== text(Infinity) && { full: text(Infinity), history: text(HISTORY_NAMES) }),
        });
      return lines;
    }),
    ...removed.map((r) => line(r, t("access.plan.deleteRole", { name: r.name }))),
  ];
}
/** Что изменилось в имени, комментарии, расписании входа и подтверждении: «было → стало». */
function cardChange(a: AccessRole, b: AccessRole, from: AccessState, to: AccessState, w: Words): string[] {
  const { t } = w;
  const comment = (r: AccessRole) => (r.comment ? quoted(r.comment) : t("access.role.plan.noComment"));
  const boss = (r: AccessRole, s: AccessState) =>
    supervision(r, r.supervision.roleId ? roleOf(s, r.supervision.roleId)?.name : undefined, w);
  const diff = (what: "comment" | "schedule" | "supervision", was: string, now: string) =>
    was === now ? [] : [t(`access.role.plan.${what}`, { from: was, to: now })];
  return [
    ...(a.name === b.name ? [] : [t("access.role.plan.name", { from: a.name, to: b.name })]),
    ...diff("comment", comment(a), comment(b)),
    ...(w.schedule ? diff("schedule", w.schedule(a, true), w.schedule(b, true)) : []),
    ...(w.supervised ? diff("supervision", boss(a, from), boss(b, to)) : []),
  ];
}
/** «Имя» — комментарий; вход: расписание; кто подтверждает. */
export function cardText(r: AccessRole, state: AccessState, w: Words): string {
  const boss = r.supervision.roleId ? roleOf(state, r.supervision.roleId)?.name : undefined;
  return [
    r.comment ? `${quoted(r.name)} — ${r.comment}` : quoted(r.name),
    ...(w.schedule ? [w.t("access.loginWhen", { when: w.schedule(r, true) })] : []),
    ...(w.supervised ? [supervision(r, boss, w)] : []),
  ].join("; ");
}
/** Глубина архива и запреты роли; пусто — ограничений нет. */
export const limitsText = ({ global: { depth, restr } }: AccessRole, w: Words): string =>
  [
    ...(depth ? [w.t("access.role.copy.depth", { depth: depthText(depth, w.t) })] : []),
    ...Object.entries(restr).flatMap(([code, on]) => (on ? [w.label("restriction", code)] : [])),
  ].join(", ");
export const isSupervised = ({ supervision: s }: AccessRole) => s.login || s.export;
export function supervision({ supervision: s }: AccessRole, boss: string | undefined, { t }: Words): string {
  if (!boss || !(s.login || s.export)) return t("access.noSupervision");
  return t("access.supervisedBy", { what: s.login && s.export ? "both" : s.login ? "login" : "export", name: boss });
}

function userPlan(from: AccessState, to: AccessState, w: Words): PlanLine[] {
  const { t } = w;
  const { added, changed, removed } = pairs(from.users, to.users);
  const roleName = (id: string) => roleOf(to, id)?.name ?? roleOf(from, id)?.name ?? id;
  const line = (u: User, text: string, roleIds: string[] = []): PlanLine => ({ text, userId: u.id, roleIds });
  const roles = (u: User) =>
    u.roleIds
      .map((id) => (u.roleUntil[id] ? `${quoted(roleName(id))} ${until(u.roleUntil[id], w)}` : quoted(roleName(id))))
      .join(", ") || t("common.no");
  const viaGroups = (u: User) =>
    allRoleIds(to, u)
      .map((id) => {
        const end = roleEnd(to, u, id);
        return end ? `${quoted(roleName(id))} ${until(end, w)}` : quoted(roleName(id));
      })
      .join(", ");
  const limits = (u: User) => t("access.plan.limits", { web: u.webSessions, mobile: u.mobileSessions });

  // Одна и та же правка → кого касается
  const same = new Map<string, { users: User[]; edit: RoleEdit | Edit }>();
  const collect = (u: User, edit: RoleEdit | Edit) => {
    const key = JSON.stringify(edit);
    const had = same.get(key);
    if (had) had.users.push(u);
    else same.set(key, { users: [u], edit });
  };
  for (const { from: a, to: b } of changed) {
    for (const e of roleEdits(a, b)) collect(b, e);
    if (a.enabled !== b.enabled) collect(b, { what: b.enabled ? "on" : "off" });
    if ((a.expiresDate ?? "") !== (b.expiresDate ?? "")) collect(b, { what: "expires", date: b.expiresDate });
  }
  const isMany = (edit: RoleEdit | Edit) => (same.get(JSON.stringify(edit))?.users.length ?? 0) > MANY;

  const logins = (list: readonly User[]) =>
    someOf(
      list.map((u) => u.login),
      w,
    );
  const bulk = (list: readonly User[], text: string, one: string): PlanLine => ({
    text,
    roleIds: [],
    people: [{ ids: list.map((u) => u.id), text: one }],
  });

  const refreshed = changed.filter(({ from: a, to: b }) => linkEdit(a, b, to) === "refresh").map((x) => x.to);
  const catalogName = (u: User) => catalogOf(to, u.catalogId)?.name ?? catalogOf(from, u.catalogId)?.name ?? "";
  const own = changed.flatMap(({ from: a, to: b }) => {
    const { login } = b;
    const lines: PlanLine[] = [];
    const link = linkEdit(a, b, to);
    if (link && !(link === "refresh" && refreshed.length > MANY))
      lines.push(
        line(
          b,
          t(`ldap.plan.user.${link}`, {
            login,
            ldap: linkOf(b).login,
            name: catalogName(link === "unlink" ? a : b),
          }),
        ),
      );
    if (a.enabled !== b.enabled && !isMany({ what: b.enabled ? "on" : "off" }))
      lines.push(line(b, t(b.enabled ? "access.plan.userOn" : "access.plan.userOff", { login })));
    if (a.twoFactorRule !== b.twoFactorRule)
      lines.push(line(b, t(`tfaRule.plan.user.${b.twoFactorRule ?? "roles"}`, { login })));
    if (a.login !== b.login) lines.push(line(b, t("access.plan.loginChange", { login: a.login, to: login })));
    // Имя пришло из каталога вместе со связью: о ней уже есть строка
    if ((a.name !== b.name && !(link && b.catalogId)) || a.email !== b.email)
      lines.push(line(b, t("access.plan.userCard", { login, card: [b.name, b.email].filter(Boolean).join(", ") })));
    if ((a.expiresDate ?? "") !== (b.expiresDate ?? "") && !isMany({ what: "expires", date: b.expiresDate }))
      lines.push(line(b, t("access.plan.userExpires", { login, when: until(b.expiresDate, w) })));
    if (a.webSessions !== b.webSessions || a.mobileSessions !== b.mobileSessions)
      lines.push(line(b, t("access.plan.userLimits", { login, limits: limits(b) })));
    if (b.password)
      lines.push(
        line(b, t(b.mustChangePassword ? "access.plan.userPasswordMust" : "access.plan.userPassword", { login })),
      );
    const left = roleEdits(a, b).filter((e) => !isMany(e));
    if (left.length)
      lines.push(
        line(
          b,
          // «Роли: нет» у человека с ролью через группу читается как потеря всех прав
          !b.roleIds.length && viaGroups(b)
            ? t("access.role.plan.viaGroups", { login, list: viaGroups(b) })
            : t("access.plan.userRoles", { login, roles: roles(b) }),
          // Как в старой: роли строки — названные в ней, по порядку; снятая — следом, чтобы её история не молчала
          [...new Set([...b.roleIds, ...left.map((e) => e.roleId)])],
        ),
      );
    return lines;
  });
  const updated = [...groupBy(refreshed.length > MANY ? refreshed : [], (u) => catalogName(u))].map(([name, list]) =>
    bulk(
      list,
      t("ldap.plan.refreshMany", { n: list.length, name, logins: logins(list) }),
      t("ldap.plan.refreshOne", { name }),
    ),
  );
  const mass = [...same.values()]
    .filter(({ users }) => users.length > MANY)
    .map(({ users, edit }): PlanLine => {
      const values = {
        n: users.length,
        logins: someOf(
          users.map((u) => u.login),
          w,
        ),
        ...("roleId" in edit && { name: roleName(edit.roleId), when: until(edit.date, w) }),
        ...(edit.what === "add" && {
          until: edit.date ? t("access.plan.termTo", { date: w.date(edit.date) }) : "",
          when: edit.date ? ` ${until(edit.date, w)}` : "",
        }),
        ...(edit.what === "expires" && { when: edit.date ? until(edit.date, w) : t("access.plan.termOff") }),
      };
      const text = t(`access.plan.mass.${edit.what}`, values);
      return {
        text,
        roleIds: "roleId" in edit ? [edit.roleId] : [],
        people: [{ ids: users.map((u) => u.id), text: t(`access.plan.massOne.${edit.what}`, values) }],
      };
    });
  // Кого завело подключение группы каталога, назовёт строка группы
  const bySync = (u: User) => u.syncedGroupId !== undefined && !from.groups.some((g) => g.id === u.syncedGroupId);
  const created = added.filter((u) => !bySync(u));
  // Синхронизация роли заводит многих одинаково: одна строка с каталогом и ролью
  const alike = groupBy(
    created.filter((u) => u.catalogId),
    (u) => JSON.stringify([u.catalogId, u.roleIds, u.roleUntil]),
  );
  const fromCatalog = [...alike.values()].filter((list) => list.length > MANY);
  const grouped = new Set(fromCatalog.flat());
  const made = created.filter((u) => !grouped.has(u));
  const manyFromCatalog = (list: readonly User[]): PlanLine[] => {
    const [first] = list;
    if (!first) return [];
    const values = { n: list.length, name: catalogName(first), roles: roles(first), logins: logins(list) };
    return [
      {
        ...bulk(list, t("ldap.plan.newUsers", values), t("ldap.plan.newOne", values)),
        roleIds: [...first.roleIds],
      },
    ];
  };
  const create = (u: User) => [
    line(
      u,
      t("access.plan.newUser", {
        card: [
          u.name ? `${u.login} (${u.name})` : u.login,
          u.email,
          t(u.enabled ? "access.on" : "access.off"),
          ...(u.catalogId ? [t("access.fromCatalog", { name: catalogName(u) })] : []),
          ...(u.expiresDate ? [t("access.plan.accountUntil", { date: w.date(u.expiresDate) })] : []),
          ...(u.webSessions || u.mobileSessions ? [t("access.plan.newLimits", { limits: limits(u) })] : []),
        ]
          .filter(Boolean)
          .join(", "),
      }),
    ),
    ...(u.password
      ? [
          line(
            u,
            t(u.mustChangePassword ? "access.plan.newPasswordMust" : "access.plan.newPassword", { login: u.login }),
          ),
        ]
      : []),
    ...(u.roleIds.length ? [line(u, t("access.plan.userRoles", { login: u.login, roles: roles(u) }), u.roleIds)] : []),
  ];
  const withGroup = (u: User) =>
    u.syncedGroupId !== undefined &&
    from.groups.some((g) => g.id === u.syncedGroupId) &&
    !to.groups.some((g) => g.id === u.syncedGroupId);
  const gone = removed.filter((u) => !withGroup(u));
  return [
    ...fromCatalog.flatMap(manyFromCatalog),
    ...(made.length > MANY
      ? [bulk(made, t("access.plan.newUsers", { n: made.length, logins: logins(made) }), t("access.plan.massOne.new"))]
      : made.flatMap(create)),
    ...own,
    ...updated,
    ...mass,
    ...(gone.length > MANY
      ? [{ text: t("access.plan.deleteUsers", { n: gone.length, logins: logins(gone) }), roleIds: [] }]
      : gone.map((u) => line(u, t("access.plan.deleteUser", { login: u.login })))),
  ];
}

/** Что стало со связью с каталогом. Каталог удалён — об этом говорит его строка. */
function linkEdit(a: User, b: User, to: AccessState): "link" | "change" | "refresh" | "unlink" | null {
  const was = a.catalogId ?? null;
  const now = b.catalogId ?? null;
  if (was === now && (!now || equal(a.ldapLink, b.ldapLink))) return null;
  if (!now) return catalogOf(to, was) ? "unlink" : null;
  if (!was) return "link";
  // Та же запись: каталог перенёс её или сменил логин, или связь раньше не записали
  return sameEntry(a, b) ? "refresh" : "change";
}

function groupBy(users: readonly User[], of: (u: User) => string): Map<string, User[]> {
  const out = new Map<string, User[]>();
  for (const u of users) out.set(of(u), [...(out.get(of(u)) ?? []), u]);
  return out;
}

interface RoleEdit {
  what: "add" | "end" | "drop";
  roleId: string;
  date: string | null;
}
type Edit = { what: "on" | "off" } | { what: "expires"; date: string | null };
/** Что изменилось в личных ролях. */
function roleEdits(a: User, b: User): RoleEdit[] {
  const end = (u: User, id: string) => u.roleUntil[id] ?? null;
  return [
    ...b.roleIds.flatMap((roleId): RoleEdit[] => {
      const date = end(b, roleId);
      if (!a.roleIds.includes(roleId)) return [{ what: "add", roleId, date }];
      return end(a, roleId) === date ? [] : [{ what: "end", roleId, date }];
    }),
    ...a.roleIds
      .filter((id) => !b.roleIds.includes(id))
      .map((roleId): RoleEdit => ({ what: "drop", roleId, date: null })),
  ];
}

/** Записи истории: у строки плана — одна, у каждого задетого ею человека — своя короткая. */
export function historyOf(lines: readonly PlanLine[], to: AccessState): AccessHistoryWrite[] {
  return lines
    .flatMap(({ text, history = text, roleIds, userId, groupId, people = [] }) => [
      {
        text: history,
        ...(roleIds[0] && { roleId: roleIds[0], roleIds }),
        ...(userId && { userId }),
        ...(groupId && { groupId }),
      },
      ...people.flatMap((p) => p.ids.filter((id) => userOf(to, id)).map((id) => ({ text: p.text, userId: id }))),
    ])
    .reverse();
}
