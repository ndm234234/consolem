import { expect, test } from "vitest";
import type { AccessUser, RoleRow, UserGroup } from "../../core/api/gen/contract.schemas";
import { alarmAudience, whoGroups, whoRoleOpen } from "./alarmWho";

const ref = {
  levels: { cam: ["FORBID", "ONLY_ARCHIVE", "MON", "FULL"] },
  joins: [],
  visibleFrom: { cam: "ONLY_ARCHIVE" },
};
const role = (id: string, alert: string, cam: string, extra: Partial<RoleRow> = {}) =>
  ({
    id,
    name: id,
    global: { unr: false, alert },
    folderAccess: {},
    kindAccess: { cam },
    ...extra,
  }) as unknown as RoleRow;
const user = (login: string, roleIds: string[], extra: Partial<AccessUser> = {}) =>
  ({
    id: login,
    login,
    name: login.toUpperCase(),
    enabled: true,
    expiresDate: null,
    roleIds,
    roleUntil: {},
    ...extra,
  }) as AccessUser;
const place = { chains: [["hall", "dom"]], exceptions: new Map<string, string>() };
const today = "2026-12-11";

test("тревогу видят роли с правом на тревоги, которым видна камера", () => {
  const roles = [
    role("op", "FULL", "MON"),
    role("blind", "FULL", "FORBID"),
    role("noAlert", "FORBID", "FULL"),
    role("folder", "VIEW", "FORBID", { folderAccess: { hall: { cam: "FULL" } } }),
    role("except", "FULL", "FULL"),
  ];
  const at = { ...place, exceptions: new Map([["except", "FORBID"]]) };
  const { roles: see } = alarmAudience(ref, roles, [], [], at, today);
  expect(see.map((r) => r.id)).toEqual(["op", "folder"]);
});

test("пользователи: включённые, с ролью сами или через группу, без истёкших", () => {
  const roles = [role("op", "FULL", "MON")];
  const users = [
    user("a", ["op"]),
    user("off", ["op"], { enabled: false }),
    user("old", ["op"], { expiresDate: "2026-01-01" }),
    user("until", ["op"], { roleUntil: { op: "2026-01-01" } }),
    user("grp", []),
    user("none", []),
  ];
  const groups = [{ memberIds: ["grp"], roleIds: ["op"], rolesUntil: null }] as unknown as UserGroup[];
  const { users: who } = alarmAudience(ref, roles, users, groups, place, today);
  expect(who.map((u) => u.login)).toEqual(["a", "grp"]);
});

test("группы по ролям, поиск и итог: человек с двумя ролями считается один раз", () => {
  const roles = [
    { id: "a", name: "А" },
    { id: "b", name: "Б" },
    { id: "c", name: "В" },
  ];
  const users = [
    { login: "chief", name: "Ёлкин", roleIds: ["a", "b"] },
    { login: "ivan", name: "Иван", roleIds: ["a"] },
  ];
  const all = whoGroups(roles, users, "");
  expect(all.groups.map((g) => [g.role.id, g.users.length])).toEqual([
    ["a", 2],
    ["b", 1],
  ]);
  expect(all).toMatchObject({ all: 2, seen: 2, multi: true });
  // «е» находит «ё»
  const found = whoGroups(roles, users, "елкин");
  expect(found.groups.map((g) => g.hits)).toEqual([1, 1]);
  expect(found).toMatchObject({ all: 2, seen: 1 });
  expect(whoGroups(roles, users, "нет").seen).toBe(0);
});

test("роль раскрыта: без запроса — как раскрыл человек, с запросом — по совпадениям, пока её не тронули", () => {
  const s = { roles: new Set(["c:a"]), flip: new Set(["c:b"]) };
  expect(whoRoleOpen(s, "c:a", false, false, 0)).toBe(true);
  expect(whoRoleOpen(s, "c:b", false, false, 0)).toBe(false);
  expect(whoRoleOpen(s, "c:b", false, true, 0)).toBe(true);
  expect(whoRoleOpen(s, "c:a", true, false, 2)).toBe(true);
  expect(whoRoleOpen(s, "c:b", true, false, 2)).toBe(false);
  expect(whoRoleOpen(s, "c:a", true, false, 0)).toBe(false);
});
