import { describe, expect, it } from "vitest";
import {
  addFromCatalog,
  cancelLink,
  isLinkDraft,
  linkUser,
  ownersIn,
  refreshLinks,
  rolesAfter,
  sameEntry,
  splitGone,
  stillGone,
  unlinkUser,
} from "./catalogLink";
import { connectGroup, emptyRights, newGroup, newRole, newUser } from "./edits";
import { rebase } from "./merge";
import { isChanged } from "./changes";
import { equal, omit, userOf, type AccessState, type Catalog, type User } from "./model";
import { roleSync } from "./roleDiff";
import { minutesOf, nextRun, partsOf, typedOf } from "./schedulePeriod";

const schedule: Catalog["schedule"] = { every: "day", at: "03:00", days: [1], tz: "UTC" };
const catalog = (id: string, patch: Partial<Catalog> = {}): Catalog => ({
  id,
  name: id,
  host: "h",
  port: 636,
  ssl: true,
  bindDn: "b",
  baseDn: "DC=x",
  filter: "",
  loginAttr: "uid",
  nameAttr: "cn",
  importOthers: false,
  schedule,
  status: "ok",
  message: "",
  entries: [],
  lastSyncAt: null,
  nextSyncAt: null,
  durationSec: 0,
  ...patch,
});
const dn = (login: string) => `CN=${login},DC=x`;
const entry = (login: string, name = login) => ({ login, name, dn: dn(login) });
const state: AccessState = {
  roles: [
    newRole("Админ", { id: "adm", global: { ...emptyRights(), unr: true } }),
    newRole("Охрана", { id: "grd" }),
    newRole("Гость", { id: "gst" }),
  ],
  users: [
    newUser("root", { id: "root", roleIds: ["adm"] }),
    newUser("ivan", { id: "ivan", name: "Иван", roleIds: ["grd"], roleUntil: { grd: "2027-01-01" }, password: "x" }),
    newUser("olga", { id: "olga", catalogId: "c1", ldapLink: { login: "o.smirnova", dn: dn("o.smirnova") } }),
    newUser("petr", { id: "petr", catalogId: "c1", roleIds: ["gst"] }),
  ],
  groups: [
    {
      ...newGroup({ name: "Смена" }),
      id: "g1",
      roleIds: ["gst"],
      memberIds: ["petr"],
      source: { catalogId: "c1", dn: "CN=ops", kind: "group", at: null, status: "ok", message: "" },
    },
  ],
  catalogs: [
    catalog("c1", {
      searchMode: "usersAndUsersInGroups",
      rolesForNewUsers: ["grd"],
      entries: [{ dn: "CN=ops", name: "ops", kind: "group", logins: ["PETR", "i.petrov", "new"] }],
    }),
  ],
};
const must = (s: AccessState, id: string): User => {
  const user = userOf(s, id);
  if (!user) throw new Error(id);
  return user;
};

describe("связь с каталогом", () => {
  it("запись ищут по DN, затем по логину; без связи логин — как в системе", () => {
    const owner = ownersIn(state, "c1");
    expect(owner({ login: "other", dn: dn("O.SMIRNOVA") })?.id).toBe("olga");
    expect(owner({ login: "Petr", dn: "CN=moved" })?.id).toBe("petr");
    expect(owner(entry("ivan"))).toBeUndefined();
  });
  it("связать: роли остаются, человек входит в группы каталога, пароль снят", () => {
    const next = linkUser("ivan", "c1", entry("i.petrov", "Иван Петров"), false)(state);
    const ivan = must(next, "ivan");
    expect([ivan.login, ivan.name, ivan.roleIds]).toEqual(["ivan", "Иван Петров", ["grd"]]);
    expect(ivan.password).toBeUndefined();
    expect(ivan.ldapLink).toEqual({ login: "i.petrov", dn: dn("i.petrov") });
    expect(rolesAfter(next, "ivan").sort()).toEqual(["grd", "gst"]);
  });
  it("заменить роли: личные — роли каталога, сроки сняты", () => {
    const petr = must(linkUser("petr", "c1", entry("p2"), true)(state), "petr");
    expect([petr.roleIds, petr.roleUntil]).toEqual([["grd"], {}]);
  });
  it("отвязать: локальный, с новым паролем и вне групп каталога", () => {
    const next = unlinkUser("petr", "Qwerty-1", true)(state);
    const petr = must(next, "petr");
    expect([petr.catalogId, petr.ldapLink, petr.password, petr.mustChangePassword]).toEqual([
      null,
      undefined,
      "Qwerty-1",
      true,
    ]);
    expect(next.groups[0]?.memberIds).toEqual([]);
  });
  it("отменить связь из черновика: всё как на сервере, прочие правки целы", () => {
    const linked = linkUser("ivan", "c1", entry("i.petrov", "Иван Петров"), true)(state);
    const edited = { ...linked, users: linked.users.map((u) => (u.id === "ivan" ? { ...u, email: "a@b.c" } : u)) };
    expect(isLinkDraft(state, must(edited, "ivan"))).toBe(true);
    const back = cancelLink(state, "ivan")(edited);
    const was = must(state, "ivan");
    const now = must(back, "ivan");
    expect([now.name, now.roleIds, now.roleUntil, now.catalogId, now.email]).toEqual([
      was.name,
      was.roleIds,
      was.roleUntil,
      was.catalogId,
      "a@b.c",
    ]);
    expect(isLinkDraft(state, now)).toBe(false);
    expect(equal(back.groups, state.groups)).toBe(true);
  });
  it("завести из каталога: занятый логин и уже связанных пропускаем", () => {
    const next = addFromCatalog("c1", [entry("new"), entry("ROOT"), entry("o.smirnova")], ["grd"], "2026-12-17")(state);
    expect(next.users).toHaveLength(state.users.length + 1);
    const made = next.users.at(-1);
    expect([made?.login, made?.catalogId, made?.roleIds]).toEqual(["new", "c1", ["grd"]]);
    expect(next.groups[0]?.memberIds).toContain(made?.id);
  });
  it("обновить связь: только у тех, кто ещё в каталоге", () => {
    const fresh = new Map([
      ["petr", { login: "petr", dn: dn("petr") }],
      ["ivan", { login: "ivan", dn: dn("ivan") }],
    ]);
    const next = refreshLinks(fresh)(state);
    expect(must(next, "petr").ldapLink).toEqual({ login: "petr", dn: dn("petr") });
    expect(must(next, "ivan").ldapLink).toBeUndefined();
  });
});

describe("синхронизация роли", () => {
  it("делит каталог на добавить, обновить, занято, без роли и исчезли", () => {
    const entries = [entry("new"), entry("root"), { ...entry("o.smirnova"), dn: dn("moved") }].map((e) => ({ ...e }));
    const out = roleSync(state, "grd", "c1", entries, "root");
    expect(out.add.map((e) => e.login)).toEqual(["new"]);
    expect(out.taken.map((e) => e.login)).toEqual(["root"]);
    expect(out.refresh.map((x) => [x.user.id, x.link.dn])).toEqual([["olga", dn("moved")]]);
    expect(out.other.map((u) => u.id)).toEqual(["olga"]);
    expect(out.gone.map((u) => u.id)).toEqual(["petr"]);
  });
  it("пустой каталог никого не удаляет", () => {
    expect(roleSync(state, "grd", "c1", [], "root").gone).toEqual([]);
  });
  it("себя, встроенного и последнего администратора не удаляем", () => {
    const users = [
      newUser("me", { id: "me", catalogId: "c1" }),
      newUser("sys", { id: "sys", catalogId: "c1", builtin: true }),
      newUser("boss", { id: "boss", catalogId: "c1", roleIds: ["adm"] }),
      newUser("bye", { id: "bye", catalogId: "c1" }),
    ];
    const { kept, doomed } = splitGone({ ...state, users }, users, "me");
    expect(kept.map((x) => [x.user.id, x.why])).toEqual([
      ["me", "self"],
      ["sys", "builtin"],
      ["boss", "lastAdmin"],
    ]);
    expect(doomed.map((u) => u.id)).toEqual(["bye"]);
  });
});

const withUser = (s: AccessState, id: string, patch: Partial<User>): AccessState => ({
  ...s,
  users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)),
});
describe("чужие и соседние правки", () => {
  it("свою связь и связь встроенного синхронизация роли не обновляет", () => {
    const own = withUser(state, "olga", { builtin: true });
    const out = roleSync(own, "grd", "c1", [entry("petr"), { ...entry("o.smirnova"), dn: dn("moved") }], "petr");
    expect(out.refresh).toEqual([]);
  });
  it("пришедшего после чтения каталога и того, чью связь сменили, исчезнувшими не считает", () => {
    const now = withUser(
      { ...state, users: [...state.users, newUser("late", { id: "late", catalogId: "c1" })] },
      "olga",
      { ldapLink: { login: "o2", dn: dn("o2") } },
    );
    expect(roleSync(now, "grd", "c1", [entry("x")], "root", state).gone.map((u) => u.id)).toEqual(["petr"]);
  });
  it("после отсчёта удаляет только тех, чью связь не тронули", () => {
    const asked = [must(state, "olga"), must(state, "petr")];
    const now = withUser(state, "olga", { ldapLink: { login: "o2", dn: dn("o2") } });
    expect(stillGone(now, asked, "root").map((u) => u.id)).toEqual(["petr"]);
    expect(stillGone(unlinkUser("petr", "x", false)(now), asked, "root")).toEqual([]);
  });
  it("две записи каталога с одним логином: вторая занята, заводят одну", () => {
    const twins = [entry("new"), { ...entry("NEW"), dn: dn("twin") }];
    const out = roleSync(state, "grd", "c1", twins, "root");
    expect([out.add.length, out.taken.map((e) => e.dn)]).toEqual([1, [dn("twin")]]);
    expect(addFromCatalog("c1", twins, [], "2026-12-17")(state).users).toHaveLength(state.users.length + 1);
  });
  it("каталог сменил логин, а DN прежний — запись та же", () => {
    const olga = must(state, "olga");
    expect(sameEntry(olga, { ...olga, ldapLink: { login: "o.new", dn: dn("O.Smirnova") } })).toBe(true);
    expect(sameEntry(olga, { ...olga, ldapLink: { login: "o.new", dn: dn("o.new") } })).toBe(false);
  });
  it("группа каталога: чужой логин в системе — не тот человек", () => {
    const s = withUser(state, "olga", { login: "ivanov" });
    const group = newGroup({
      name: "G",
      source: { catalogId: "c1", dn: "CN=g", kind: "group", at: null, status: "ok", message: "" },
    });
    const next = connectGroup(group, ["ivanov", "O.Smirnova", "fresh"], "2026-12-17")(s);
    expect(next.users.map((u) => u.login).slice(s.users.length)).toEqual(["fresh"]);
    expect(next.groups.at(-1)?.memberIds).toEqual(["olga", next.users.at(-1)?.id]);
  });
  it("отмена связи возвращает смену пароля, роли до замены и роль, которую дали позже", () => {
    const server = withUser(state, "ivan", { mustChangePassword: true });
    const kept = cancelLink(server, "ivan")(linkUser("ivan", "c1", entry("i.petrov"), false)(server));
    expect(must(kept, "ivan").mustChangePassword).toBe(true);
    const clean = { ...server, users: server.users.map((u) => omit(u, "password")) };
    expect(isChanged(clean, cancelLink(clean, "ivan")(linkUser("ivan", "c1", entry("i.petrov"), false)(clean)))).toBe(
      false,
    );
    const swapped = linkUser("petr", "c1", entry("p3"), true)(linkUser("petr", "c1", entry("p2"), true)(server));
    const more = withUser(swapped, "petr", { roleIds: ["grd", "adm"] });
    expect(must(cancelLink(server, "petr")(more), "petr").roleIds).toEqual(["gst", "adm"]);
    // Роли сменили сами, и они совпали с ролями каталога: это не замена
    const own = withUser(server, "petr", { roleIds: ["grd"] });
    expect(must(cancelLink(server, "petr")(linkUser("petr", "c1", entry("p2"), false)(own)), "petr").roleIds).toEqual([
      "grd",
    ]);
  });
  it("один обновил связь, другой отвязал: связи без каталога нет, замена ролей помнится", () => {
    const mine = refreshLinks(new Map([["petr", { login: "petr", dn: dn("petr") }]]))(state);
    const theirs = withUser(state, "petr", { catalogId: null });
    expect(must(rebase(state, mine, theirs), "petr").ldapLink).toBeUndefined();
    const swapped = linkUser("ivan", "c1", entry("i.petrov"), true)(state);
    expect(rebase(state, swapped, { ...state }).swapped).toEqual(swapped.swapped);
  });
});

describe("промежуток синхронизации", () => {
  it("дни, часы и минуты туда и обратно; пределы — из контракта", () => {
    expect(partsOf(1530)).toEqual({ d: 1, h: 1, m: 30 });
    expect(minutesOf(typedOf(1530))).toBe(1530);
    expect(minutesOf({ d: "", h: "", m: "10" })).toBe(10);
    expect(minutesOf({ d: "0", h: "0", m: "9" })).toBeNull();
    expect(minutesOf({ d: "7", h: "0", m: "1" })).toBeNull();
    expect(minutesOf({ d: "1", h: "x", m: "0" })).toBeNull();
  });
  it("следующий запуск: выключено — нет, промежуток — от сейчас; включено равно пустому полю", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    expect(nextRun({ ...schedule, enabled: false }, now)).toBeNull();
    expect(nextRun({ ...schedule, periodMinutes: 90 }, now)).toBe("2026-12-17T11:30:00.000Z");
    expect(equal(schedule, { ...schedule, enabled: true })).toBe(true);
    expect(equal(schedule, { ...schedule, enabled: false })).toBe(false);
  });
});
