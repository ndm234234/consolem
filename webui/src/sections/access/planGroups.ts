import type { AccessState, UserGroup } from "./model";
import { catalogOf, equal, omit, roleOf, userOf } from "./model";
import { pairs } from "./changes";
import { someOf, until, type PlanLine, type Words } from "./words";

/** Строки плана о группах пользователей и каталогах. */
export function groupPlan(from: AccessState, to: AccessState, w: Words): PlanLine[] {
  const { t } = w;
  const groups = pairs(from.groups, to.groups);
  const quoted = (id: string) => `«${roleOf(to, id)?.name ?? roleOf(from, id)?.name ?? id}»`;
  const roles = (g: UserGroup) => g.roleIds.map(quoted).join(", ") || t("access.withoutRoles");
  const logins = (ids: readonly string[]) =>
    someOf(
      ids.map((id) => userOf(to, id)?.login ?? userOf(from, id)?.login ?? id),
      w,
    );
  // Роли, названные в строке, — как в старой: история роли тоже их видит
  const line = (g: UserGroup, text: string, people: PlanLine["people"] = [], roleIds: string[] = []): PlanLine => ({
    text,
    groupId: g.id,
    roleIds,
    people,
  });
  return [
    ...groups.added.map((g) => {
      const { name } = g;
      const term = g.roleIds.length && g.rolesUntil ? ` ${until(g.rolesUntil, w)}` : "";
      const values = { name, roles: roles(g), until: term, n: g.memberIds.length };
      if (!g.source)
        return line(
          g,
          t("access.plan.newGroup", values),
          [{ ids: g.memberIds, text: t("access.plan.joined", { name }) }],
          [...g.roleIds],
        );
      const made = g.memberIds.filter((id) => !userOf(from, id));
      return line(
        g,
        t("access.plan.connected", { ...values, dn: g.source.dn, made: made.length }),
        [
          { ids: made, text: t("access.plan.madeBySync", { name: catalogOf(to, g.source.catalogId)?.name ?? "" }) },
          { ids: g.memberIds.filter((id) => userOf(from, id)), text: t("access.plan.joinedByCatalog", { name }) },
        ],
        [...g.roleIds],
      );
    }),
    ...groups.changed.flatMap(({ from: a, to: b }) => {
      const { name } = b;
      const lines: PlanLine[] = [];
      if (a.name !== b.name) lines.push(line(b, t("access.plan.groupRenamed", { from: a.name, name })));
      if (a.comment !== b.comment) lines.push(line(b, t("access.plan.groupComment", { name })));
      if (a.source && !b.source) {
        const catalog = catalogOf(from, a.source.catalogId)?.name ?? "";
        lines.push(line(b, t("access.plan.groupManual", { name, catalog })));
      }
      const came = b.memberIds.filter((id) => !a.memberIds.includes(id));
      const left = a.memberIds.filter((id) => !b.memberIds.includes(id));
      if (came.length)
        lines.push(
          line(b, t("access.plan.groupJoined", { name, n: came.length, logins: logins(came) }), [
            { ids: came, text: t("access.plan.joined", { name }) },
          ]),
        );
      if (left.length)
        lines.push(
          line(b, t("access.plan.groupLeft", { name, n: left.length, logins: logins(left) }), [
            { ids: left, text: t("access.plan.left", { name }) },
          ]),
        );
      const added = b.roleIds.filter((id) => !a.roleIds.includes(id));
      const dropped = a.roleIds.filter((id) => !b.roleIds.includes(id));
      const edits = [
        ...added.map((id) => `+ ${quoted(id)}`),
        ...dropped.map((id) => `− ${quoted(id)}`),
        ...(a.rolesUntil === b.rolesUntil ? [] : [t("access.plan.term", { when: until(b.rolesUntil, w) })]),
      ];
      if (edits.length)
        lines.push(line(b, t("access.plan.groupRoles", { name, edits: edits.join(", ") }), [], [...added, ...dropped]));
      return lines;
    }),
    ...groups.removed.map((g) => {
      const values = { name: g.name, n: g.memberIds.length };
      const people = [{ ids: g.memberIds, text: t("access.plan.leftDeleted", { name: g.name }) }];
      if (!g.source) return line(g, t("access.plan.groupDeleted", values), people);
      const gone = from.users.filter((u) => u.syncedGroupId === g.id && !userOf(to, u.id)).length;
      const tail = gone ? t("access.plan.goneBySync", { n: gone }) : "";
      return line(g, t("access.plan.disconnected", { ...values, dn: g.source.dn, gone: tail }), people);
    }),
    ...catalogPlan(from, to, w),
  ];
}

function catalogPlan(from: AccessState, to: AccessState, w: Words): PlanLine[] {
  const { t } = w;
  const { added, changed, removed } = pairs(from.catalogs, to.catalogs);
  const plain = (text: string): PlanLine => ({ text, roleIds: [] });
  return [
    ...added.flatMap((c) => [
      plain(t("access.plan.newCatalog", { name: c.name, address: `${c.host}:${c.port}` })),
      ...(c.password ? [plain(t("access.plan.catalogPasswordNew", { name: c.name }))] : []),
    ]),
    ...changed.flatMap(({ from: a, to: b }) => {
      const schedule = JSON.stringify(a.schedule) !== JSON.stringify(b.schedule);
      const connection = !equal(omit(a, "name", "password", "schedule"), omit(b, "name", "password", "schedule"));
      const password = b.hasPassword ? "access.plan.catalogPassword" : "access.plan.catalogPasswordNew";
      return [
        ...(a.name !== b.name ? [plain(t("access.plan.catalogRenamed", { from: a.name, name: b.name }))] : []),
        ...(connection ? [plain(t("access.plan.catalogConnection", { name: b.name }))] : []),
        // Значение пароля план и «История» не называют
        ...(b.password ? [plain(t(password, { name: b.name }))] : []),
        ...(schedule
          ? [plain(t("access.plan.catalogSchedule", { name: b.name, when: w.sync?.(b.schedule) ?? "" }))]
          : []),
      ];
    }),
    ...removed.map((c) => plain(t("access.plan.catalogDeleted", { name: c.name }))),
  ];
}
