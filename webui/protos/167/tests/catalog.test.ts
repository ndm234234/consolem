import { describe, expect, it } from "vitest";
import { bareGroups, withoutBare } from "../src/sections/access/bareGroups";
import { catalogUsers, deleteCatalog, entryLoss } from "../src/sections/access/catalogDelete";
import { dnName, fromTemplate, isDn, templateOf, worthSync } from "../src/sections/access/catalogModes";
import * as edit from "../src/sections/access/edits";
import { rebase } from "../src/sections/access/merge";
import type { AccessState, Catalog } from "../src/sections/access/model";

const today = "2026-06-15";
const WEB = { ...edit.emptyRights(), feat: ["WEB_UI_LOGIN"] };
const admin = edit.newRole("Админ", { id: "adm", global: { ...WEB, unr: true } });
const guard = edit.newRole("Охрана", { id: "grd", global: WEB });
const corp = { id: "corp", name: "corp.local", searchMode: "users", rolesForNewUsers: ["grd"] } as unknown as Catalog;
const source = { catalogId: "corp", dn: "CN=Ops", kind: "group", status: "ok", at: null, message: "" } as const;
const root = edit.newUser("root", { id: "root", roleIds: ["adm"], hasPassword: true });
const group = (id: string, more: Parameters<typeof edit.newGroup>[0]) => ({ ...edit.newGroup(more), id });
const fromCorp = (id: string, more = {}) =>
  edit.newUser(id, { id, catalogId: "corp", hasPassword: false, roleIds: ["grd"], ...more });
const ops = group("ops", { name: "Ops", roleIds: ["grd"], memberIds: ["ivan"], source });
const state: AccessState = {
  roles: [admin, guard],
  users: [root, fromCorp("ivan", { syncedGroupId: "ops" }), fromCorp("olga")],
  groups: [ops],
  catalogs: [corp],
};
const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);

describe("удалить каталог", () => {
  it("вместе с людьми: уходят они и группы, своя запись остаётся обычной", () => {
    const people = ids(catalogUsers(state, "corp", "olga"));
    expect(people).toEqual(["ivan"]);
    const after = deleteCatalog("corp", people)(state);
    expect(ids(after.users)).toEqual(["root", "olga"]);
    expect(after.users.find((u) => u.id === "olga")?.catalogId).toBeNull();
    expect([after.groups, after.catalogs]).toEqual([[], []]);
  });
  it("без людей: люди и группы становятся обычными, роли и состав те же", () => {
    const after = deleteCatalog("corp", null)(state);
    expect(ids(after.users)).toEqual(["root", "ivan", "olga"]);
    expect(after.users.every((u) => !u.catalogId && !u.syncedGroupId)).toBe(true);
    expect(after.groups).toEqual([{ ...ops, source: null }]);
  });
  it("синхронизация привела человека: после подтверждения и в черновике он становится обычным", () => {
    const petr = fromCorp("petr");
    const fresh = { ...state, users: [...state.users, petr] };
    const confirmed = deleteCatalog("corp", ["ivan", "olga"]);
    const plain = { ...petr, catalogId: null };
    expect(confirmed(fresh).users).toEqual([root, plain]);
    expect(rebase(state, confirmed(state), fresh).users).toEqual([root, plain]);
  });
  it("вход: считает тех, у кого нет своего пароля, и не даёт остаться без администратора", () => {
    const loss = (s: AccessState) => entryLoss(s, deleteCatalog("corp", null)(s), "corp", today);
    expect(loss(state)).toEqual({ lost: 2, already: 0, noAdmin: false });
    const chief = fromCorp("chief", { roleIds: ["adm"] });
    const only = { ...state, users: [chief, fromCorp("out", { roleIds: [] })] };
    expect(loss(only)).toEqual({ lost: 1, already: 1, noAdmin: true });
    expect(loss({ ...only, users: [{ ...chief, hasPassword: true }] }).noAdmin).toBe(false);
  });
});

describe("группы каталога без ролей", () => {
  it("новая не уходит вместе с теми, кого завела; у прежней роли остаются", () => {
    const fresh = group("new", { name: "New", memberIds: ["anna"], source: { ...source, dn: "CN=New" } });
    const draft: AccessState = {
      ...state,
      users: [...state.users, fromCorp("anna", { syncedGroupId: "new" })],
      groups: [{ ...ops, roleIds: [] }, fresh],
    };
    const bare = bareGroups(state, draft);
    expect(ids(bare)).toEqual(["ops", "new"]);
    expect(withoutBare(state, draft, bare)).toEqual(state);
  });
  it("обычную группу и ту, чью роль удалили, не называет", () => {
    const plain = group("p", { name: "P" });
    const draft = { ...state, roles: [admin], groups: [{ ...ops, roleIds: [] }, plain] };
    expect(bareGroups(state, draft)).toEqual([]);
  });
});

describe("синхронизация после «Применить»", () => {
  const withCatalog = (more: Partial<Catalog>, s = state): AccessState => ({ ...s, catalogs: [{ ...corp, ...more }] });
  it("новый каталог и другие роли новых пользователей", () => {
    expect(worthSync({ ...state, catalogs: [] }, state)).toEqual(["corp"]);
    expect(worthSync(state, withCatalog({ rolesForNewUsers: ["adm"] }))).toEqual(["corp"]);
  });
  it("другое имя, режим «Группы» и удалённая роль её не требуют", () => {
    expect(worthSync(state, withCatalog({ name: "x" }))).toEqual([]);
    expect(worthSync(state, withCatalog({ searchMode: "groups", rolesForNewUsers: [] }))).toEqual([]);
    expect(worthSync(state, withCatalog({ rolesForNewUsers: [] }, { ...state, roles: [admin] }))).toEqual([]);
  });
});

describe("поиск в каталоге", () => {
  it("шаблон меняет обычные значения и оставляет свои", () => {
    const now = {
      filter: "(department=x)",
      groupFilter: "",
      loginAttr: "SAMAccountName",
      nameAttr: "cn",
      dnAttr: "my",
    };
    expect(templateOf("my")).toBeNull();
    expect({ ...now, ...fromTemplate(now, "openLdap") }).toEqual({
      filter: "(department=x)",
      groupFilter: "(objectClass=groupOfNames)",
      loginAttr: "uid",
      nameAttr: "cn",
      dnAttr: "entryDN",
    });
  });
  it("DN: форма и имя, запятая в имени", () => {
    expect(["CN=A,DC=b", "cn=a\\, b, dc=c"].map(isDn)).toEqual([true, true]);
    expect(["Guards", "CN=,DC=b", ""].map(isDn)).toEqual([false, false, false]);
    expect(dnName("CN=A\\, B,DC=c")).toBe("A, B");
  });
});
