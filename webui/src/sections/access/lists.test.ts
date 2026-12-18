import { describe, expect, it } from "vitest";
import { assignNew } from "./assignNew";
import { isUsual, placeColumn, readColumns, turnColumn, usualColumns } from "./columnOrder";
import { copyForm, liveForm, roleTerms, rolesVia } from "./copyUser";
import * as edit from "./edits";
import { bySort, isFiltered, nextSort, NO_FACETS, passes, USER_STATES, type Sort } from "./filterUsers";
import type { AccessState, User, UserGroup } from "./model";
import { between } from "./rowOrder";
import { treeLines } from "./treeLines";

const today = "2026-06-15";
const boss = edit.newRole("Администратор", { id: "adm", global: { ...edit.emptyRights(), unr: true } });
const guard = edit.newRole("Охрана", { id: "grd" });
const audit = edit.newRole("Аудитор", { id: "aud" });
const root = edit.newUser("root", { id: "root", name: "Главный", roleIds: ["adm"] });
const ivan = edit.newUser("ivan", {
  id: "ivan",
  name: "Иван Петров",
  email: "I.Petrov@corp.local",
  roleIds: ["grd", "aud"],
  roleUntil: { grd: "2026-12-01" },
  createdDate: "2026-03-10",
  catalogId: "cat",
  webSessions: 2,
});
const anna = edit.newUser("anna", { id: "anna", name: "Анна", roleIds: ["grd"] });
const group = (name: string) => edit.newGroup({ name, comment: "", rolesUntil: null });
const shift = { ...group("Смена"), id: "g1", roleIds: ["aud"], memberIds: ["ivan"] };
const bosses = { ...group("Старшие"), id: "g2", roleIds: ["adm"], memberIds: ["ivan"] };
const state: AccessState = {
  roles: [boss, guard, audit],
  users: [root, ivan, anna],
  groups: [shift, bosses],
  catalogs: [],
};
const names = (list: readonly User[]) => list.map((u) => u.login);

describe("фильтр пользователей", () => {
  const terms = { today, now: Date.parse(`${today}T12:00:00Z`), staleDays: 90, soonDays: 14 };
  const found = (patch: Partial<typeof NO_FACETS>, all: AccessState = state) =>
    names(all.users.filter((u) => passes(all, { ...NO_FACETS, ...patch }, u, terms)));
  it("роль берёт и личные, и полученные от группы", () => {
    expect(found({ role: "adm" })).toEqual(["root", "ivan"]);
    expect(found({ role: "grd", group: "g1" })).toEqual(["ivan"]);
  });
  it("состояние отбирает вместе с остальным фильтром и включает его", () => {
    const people = [
      edit.newUser("off", { id: "off", enabled: false, roleIds: ["grd"], lastLoginDate: today }),
      edit.newUser("bare", { id: "bare", lastLoginDate: today }),
      edit.newUser("shut", { id: "shut", roleIds: ["grd"], lastLoginDate: today, lockedUntil: "9999-12-31T00:00:00Z" }),
      edit.newUser("old", { id: "old", roleIds: ["grd"], lastLoginDate: "2026-01-01" }),
      edit.newUser("late", { id: "late", roleIds: ["grd"], lastLoginDate: today, expiresDate: "2026-06-14" }),
      edit.newUser("soon", {
        id: "soon",
        roleIds: ["grd", "aud"],
        roleUntil: { grd: "2026-06-20" },
        lastLoginDate: today,
      }),
    ];
    const all = { ...state, users: people };
    const by = (id: (typeof USER_STATES)[number]) => found({ state: id }, all);
    expect(by("off")).toEqual(["off"]);
    // У выключенного и у того, чей срок прошёл, роли не действуют
    expect(by("noRoles")).toEqual(["off", "bare", "late"]);
    expect(by("locked")).toEqual(["shut"]);
    expect(by("stale")).toEqual(["old"]);
    expect(by("expired")).toEqual(["late"]);
    expect(by("soon")).toEqual(["soon"]);
    expect(by("many")).toEqual(["soon"]);
    expect(found({ state: "soon", role: "adm" }, all)).toEqual([]);
    expect(isFiltered({ ...NO_FACETS, state: "off" })).toBe(true);
    expect(isFiltered(NO_FACETS)).toBe(false);
  });
  it("источник и часть почты без регистра", () => {
    expect(found({ source: "local" })).toEqual(["root", "anna"]);
    expect(found({ source: "ldap" })).toEqual(["ivan"]);
    expect(found({ email: " petrov@CORP " })).toEqual(["ivan"]);
  });
  it("промежуток включает оба конца, без даты пользователь не подходит", () => {
    expect(found({ from: "2026-03-10", to: "2026-03-10" })).toEqual(["ivan"]);
    expect(found({ from: "2026-03-11" })).toEqual([]);
    expect(found({ to: "2026-03-09" })).toEqual([]);
  });
  it("перевёрнутый промежуток не действует", () => {
    const turned = { ...NO_FACETS, from: "2026-05-01", to: "2026-01-01" };
    expect(isFiltered(turned)).toBe(false);
    expect(found(turned)).toHaveLength(3);
  });
});

describe("сортировка", () => {
  const order = (sort: Sort) =>
    names(
      [...state.users].sort(
        bySort(
          sort,
          (a, b) => a.localeCompare(b, "ru"),
          (u) => u.catalogId ?? "Локальный",
        ),
      ),
    );
  it("по возрастанию, по убыванию, обычный порядок", () => {
    const up = nextSort(null, "name");
    const down = nextSort(up, "name");
    expect([up, down, nextSort(down, "name")]).toEqual([{ by: "name", desc: false }, { by: "name", desc: true }, null]);
    expect(nextSort(down, "email")).toEqual({ by: "email", desc: false });
  });
  it("по имени в обе стороны", () => {
    expect(order({ by: "name", desc: false })).toEqual(["anna", "root", "ivan"]);
    expect(order({ by: "name", desc: true })).toEqual(["ivan", "root", "anna"]);
  });
  it("пустые стоят в конце при любом направлении", () => {
    expect(order({ by: "email", desc: false })[0]).toBe("ivan");
    expect(order({ by: "email", desc: true })[0]).toBe("ivan");
  });
});

describe("столбцы", () => {
  it("битое и пустое значение — обычные столбцы", () => {
    for (const saved of [null, "", "{", "5", "[]", '[{"id":"nope","on":true}]', '[{"id":"constructor","on":true}]'])
      expect(readColumns(saved)).toEqual(usualColumns());
  });
  it("незнакомый столбец отбрасывается, новый встаёт на своё место", () => {
    const saved = [
      { id: "state", on: true },
      { id: "old", on: true },
      { id: "name", on: false },
      { id: "name", on: true },
    ];
    const list = readColumns(JSON.stringify(saved));
    expect(list.map((c) => c.id).sort()).toEqual(
      usualColumns()
        .map((c) => c.id)
        .sort(),
    );
    expect(list[0]).toEqual({ id: "state", on: true });
    expect(list.slice(1, 3)).toEqual([
      { id: "name", on: false },
      { id: "email", on: false },
    ]);
  });
  it("порядок и видимость", () => {
    const moved = placeColumn(usualColumns(), "state", "name");
    expect(moved[0]?.id).toBe("state");
    expect(isUsual(moved)).toBe(false);
    expect(isUsual(placeColumn(moved, "state", "lastLogin"))).toBe(true);
    expect(turnColumn(usualColumns(), "email", true).filter((c) => c.on)).toHaveLength(6);
  });
  it("новый столбец 2FA встаёт после «Ролей» в запомненном порядке", () => {
    const saved = usualColumns().filter((c) => c.id !== "twoFactor");
    const ids = readColumns(JSON.stringify(saved)).map((c) => c.id);
    expect(ids.indexOf("twoFactor")).toBe(ids.indexOf("roles") + 1);
  });
});

describe("промежуток выбора", () => {
  const rows = ["a", "b", "a", "c"].map((id, i) => ({ key: `${i}`, id }));
  const last = { key: "3", id: "c" };
  it("в обе стороны, один человек — один раз", () => {
    expect(between(rows, "1", last)).toEqual(["b", "a", "c"]);
    expect(between(rows, "3", { key: "1", id: "b" })).toEqual(["b", "a", "c"]);
  });
  it("прошлой строки не видно — только эта", () => {
    expect(between(rows, null, last)).toEqual(["c"]);
    expect(between(rows, "нет", last)).toEqual(["c"]);
  });
});

describe("копия пользователя", () => {
  const who = { today, admin: true, login: "User1" };
  it("берёт роли, их сроки, ручные группы и лимиты; логин, имя и почта — свои", () => {
    const f = copyForm(state, ivan, who);
    expect(f).toMatchObject({ login: "User1", name: "", email: "", password: "", web: "2", roleIds: ["grd", "aud"] });
    expect(f.copy).toMatchObject({ ldap: true, roleUntil: { grd: "2026-12-01" }, expired: [], admin: [] });
    expect(liveForm(state, f, true).groups.map((g) => g.id)).toEqual(["g1", "g2"]);
  });
  it("роль с прошедшим сроком, прошедший срок записи и группу каталога не берёт", () => {
    const old = { ...ivan, roleUntil: { grd: "2026-06-01" }, expiresDate: "2026-06-01" };
    const source = { catalogId: "cat", dn: "x" } as NonNullable<UserGroup["source"]>;
    const s = { ...state, groups: [{ ...shift, source }] };
    const f = copyForm(s, old, who);
    expect(f.roleIds).toEqual(["aud"]);
    expect(f.expires).toBe("");
    // Роль «Аудитор» у него и личная: копия её получает
    expect(f.copy?.catalogRoles).toEqual([]);
    expect(copyForm(s, { ...ivan, roleIds: ["grd"] }, who).copy?.catalogRoles).toEqual(["Аудитор"]);
    expect(f.copy).toMatchObject({ expired: ["Охрана"], accountEnd: "2026-06-01", groupIds: [] });
  });
  it("личная роль с прошедшим сроком, которую даёт и группа, не названа непереданной", () => {
    const old = { ...ivan, roleIds: ["aud"], roleUntil: { aud: "2026-06-01" } };
    expect(copyForm(state, old, who).copy).toMatchObject({ expired: [], catalogRoles: [] });
    const source = { catalogId: "cat", dn: "x" } as NonNullable<UserGroup["source"]>;
    const s = { ...state, groups: [{ ...shift, source }] };
    expect(copyForm(s, old, who).copy).toMatchObject({ expired: [], catalogRoles: ["Аудитор"] });
  });
  it("не администратор не получает «Администратора» ни ролью, ни группой", () => {
    const f = copyForm(state, { ...ivan, roleIds: ["adm", "grd"] }, { ...who, admin: false });
    expect(f.roleIds).toEqual(["grd"]);
    expect(f.copy).toMatchObject({ admin: ["Администратор"], adminGroups: ["Старшие"], groupIds: ["g1"] });
    // Мастер из браузера мог остаться от администратора
    const left = liveForm(state, copyForm(state, { ...ivan, roleIds: ["adm", "grd"] }, who), false);
    expect(left.roleIds).toEqual(["grd"]);
    expect(left.groups.map((g) => g.id)).toEqual(["g1"]);
  });
  it("роль и группу удалили, пока мастер свёрнут, — их нет и в результате", () => {
    const f = copyForm(state, ivan, who);
    const left = liveForm({ ...state, roles: [boss, guard], groups: [bosses] }, f, true);
    expect(left.roleIds).toEqual(["grd"]);
    expect(left.groups.map((g) => g.id)).toEqual(["g2"]);
  });
  it("общий срок заменяет сроки всех ролей", () => {
    expect(roleTerms(["grd", "aud"], "", { grd: "2026-12-01" })).toEqual({ grd: "2026-12-01" });
    expect(roleTerms(["grd", "aud"], "2027-01-01", { grd: "2026-12-01" })).toEqual({
      grd: "2027-01-01",
      aud: "2027-01-01",
    });
  });
  it("группа с прошедшим сроком ролей не даёт", () => {
    expect(rolesVia([shift], today)).toEqual(["aud"]);
    expect(rolesVia([{ ...shift, rolesUntil: "2026-06-01" }], today)).toEqual([]);
  });
});

it("назначить несколько ролей: у кого роль есть, у того её срок прежний", () => {
  const next = assignNew(["ivan", "anna"], ["grd", "aud"], "2027-01-01")(state);
  const of = (id: string) => next.users.find((u) => u.id === id);
  expect(of("ivan")?.roleUntil).toEqual({ grd: "2026-12-01" });
  expect(of("anna")?.roleIds).toEqual(["grd", "aud"]);
  expect(of("anna")?.roleUntil).toEqual({ aud: "2027-01-01" });
});

describe("дерево", () => {
  const folders = [
    { id: "dom", name: "Домен", parent: null, depth: 0 },
    { id: "f1", name: "Склад", parent: "dom", depth: 1 },
  ];
  const tree = (more: Partial<Parameters<typeof treeLines>[0]>) =>
    treeLines({
      state,
      folders,
      catalogs: null,
      groupsOn: true,
      keysOn: true,
      labels: { cats: "Каталоги", keys: "Ключи доступа" },
      q: "",
      at: "roles",
      opened: (key) => key === "roles",
      flipped: new Set(),
      portions: {},
      ...more,
    });
  const keys = (more: Parameters<typeof tree>[0]) => tree(more).lines.map((x) => x.key);

  it("поиск раскрывает роль, под которой стоит найденный, и считает только совпавшие строки", () => {
    const { hits } = tree({ q: "ivan" });
    expect(hits.map((h) => h.key)).toEqual([
      "role:adm/user:ivan",
      "role:grd/user:ivan",
      "role:aud/user:ivan",
      "user:ivan",
    ]);
    expect(keys({ q: "ivan" })).toContain("role:grd/user:ivan");
    expect(keys({ q: "ivan" })).not.toContain("user:anna");
    expect(keys({})).not.toContain("role:grd/user:ivan");
  });
  it("ветку можно свернуть и во время поиска", () => {
    expect(keys({ q: "ivan", flipped: new Set(["role:grd"]) })).not.toContain("role:grd/user:ivan");
  });
  it("ключи строк не повторяются", () => {
    const all = keys({ opened: () => true });
    expect(new Set(all).size).toBe(all.length);
  });
  it("найденная папка видна вместе с папкой над ней", () => {
    expect(keys({ q: "склад" })).toEqual(expect.arrayContaining(["grp:dom", "grp:f1"]));
    expect(tree({ q: "склад" }).hits.map((h) => h.key)).toEqual(["grp:f1"]);
  });
  it("сотни найденных — порция и «Ещё N», а шаг знает всех", () => {
    const users = Array.from({ length: 300 }, (_, i) => edit.newUser(`guard${i}`, { id: `u${i}`, roleIds: ["grd"] }));
    const many = { ...state, users };
    const { lines, hits } = tree({ state: many, q: "guard" });
    expect(lines.length).toBeLessThan(90);
    expect(lines.find((x) => x.key === "users/more")?.rest).toBe(250);
    expect(hits).toHaveLength(600);
    const last = hits.at(-1);
    expect(last?.branch).toBe("users");
    const portions = { users: (last?.index ?? 0) + 1 };
    expect(tree({ state: many, q: "guard", portions }).lines.some((x) => x.key === last?.key)).toBe(true);
  });
});
