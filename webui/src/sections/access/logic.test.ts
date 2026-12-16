import { afterEach, describe, expect, it } from "vitest";
import type { ReferenceAccess } from "../../core/api/gen/contract.schemas";
import { cellHistoryOf, changesOf, isChanged } from "./changes";
import * as edit from "./edits";
import { lockout } from "./guard";
import { impactOf } from "./impact";
import { issuesOf } from "./issues";
import { chain, effective, folderLevel, join, roleLevel, rulesOf, type Folders, type Target } from "./levels";
import { accessDraft, dropAccessDraft, settleDraft, settleSent } from "./draftStore";
import { rebase } from "./merge";
import { equal, type AccessState } from "./model";
import { activeRoles, canSignIn, isStale, roleEnd } from "./people";
import { deleteRoles } from "./roleDelete";
import { rightsChange } from "./planRights";
import { historyOf, planOf } from "./plan";
import type { Words } from "./words";

const today = "2026-06-15";
const rules = rulesOf(
  {
    levels: { cam: ["FORBID", "ONLY_ARCHIVE", "MON", "ARCHIVE", "FULL"], arch: ["FORBID", "FULL"] },
    defaults: [{ key: "cam", levels: "cam" }],
    folderFields: ["cam"],
    visibleFrom: { cam: "ONLY_ARCHIVE" },
    joins: [{ kind: "cam", levels: ["MON", "ONLY_ARCHIVE"], level: "ARCHIVE" }],
  } as unknown as ReferenceAccess,
  new Map(),
);
const folder = (id: string, parent: string | null, depth: number) => ({ id, name: id, parent, domain: "dom", depth });
const folders: Folders = new Map(
  [folder("dom", null, 0), folder("f1", "dom", 1), folder("f11", "f1", 2), folder("f2", "dom", 1)].map((f) => [
    f.id,
    f,
  ]),
);
const world = { rules, folders, today };
const cam = (id: string, ...at: string[]): Target => ({
  id,
  name: id,
  kind: "camera",
  classes: ["cam"],
  folders: at,
  domain: "dom",
});
const admin = edit.newRole("Админ", { id: "adm", global: { ...edit.emptyRights(), unr: true } });
const guard = edit.newRole("Охрана", {
  id: "grd",
  global: { ...edit.emptyRights(), feat: ["WEB_UI_LOGIN"] },
  kindAccess: { cam: "FORBID" },
  folderAccess: { dom: { cam: "ONLY_ARCHIVE" }, f1: { cam: "MON" } },
});
const root = edit.newUser("root", { id: "root", roleIds: ["adm"], lastLoginDate: today });
const ivan = edit.newUser("ivan", { id: "ivan", roleIds: ["grd"], lastLoginDate: today });
const state: AccessState = { roles: [admin, guard], users: [root, ivan], groups: [], catalogs: [] };
const person = (s: AccessState, id: string) => {
  const u = s.users.find((x) => x.id === id);
  if (!u) throw new Error(id);
  return u;
};
const group = (more: Partial<ReturnType<typeof edit.newGroup>>) => ({
  ...edit.newGroup({ name: "Г" }),
  id: "g",
  ...more,
});

describe("уровни роли", () => {
  const level = (t: Target, role = guard) => roleLevel(rules, folders, role, t, "cam");
  it("папки — от ближайшей к домену", () => {
    expect(chain(folders, "f11")).toEqual(["f11", "f1", "dom"]);
  });
  it("ближайшая заданная папка сильнее верхней", () => {
    expect(level(cam("c", "f11"))).toMatchObject({ level: "MON", from: "folder", folders: ["f1"], via: "f11" });
    expect(level(cam("c", "f2")).level).toBe("ONLY_ARCHIVE");
  });
  it("объект вне папок берёт значение домена, а вне доменов — умолчание", () => {
    expect(level(cam("c", "dom")).level).toBe("ONLY_ARCHIVE");
    expect(level(cam("c"))).toEqual({ level: "FORBID", from: "default" });
  });
  it("из нескольких папок уровни складываются", () => {
    expect(level(cam("c", "f1", "f2")).level).toBe("ARCHIVE");
  });
  it("исключение сильнее папок, умолчание роли слабее", () => {
    const role = { ...guard, objectAccess: { c: { cam: "FORBID" } } };
    expect(level(cam("c", "f1"), role)).toEqual({ level: "FORBID", from: "object" });
    expect(roleLevel(rules, folders, role, cam("c", "f1"), "cam", true).level).toBe("MON");
  });
  it("администратор — всё", () => {
    expect(level(cam("c"), admin)).toEqual({ level: "FULL", from: "admin" });
  });
  it("без своего значения папка берёт верхнее", () => {
    expect(folderLevel(rules, folders, guard, "f1", "cam", false).level).toBe("ONLY_ARCHIVE");
    expect(join(rules, "cam", ["FULL", "MON", "ONLY_ARCHIVE"])).toBe("FULL");
  });
});

describe("итог человека", () => {
  const viewer = edit.newRole("Архив", { id: "arc", kindAccess: { cam: "ONLY_ARCHIVE" } });
  const both = edit.together(edit.addRole(viewer), edit.assign("ivan", "arc"))(state);
  const total = (s: AccessState, t: Target, id = "ivan") => effective(world, s, person(s, id), t, "cam");
  it("наибольшее по ролям; пара уровней складывается", () => {
    expect(total(both, cam("c", "f1"))).toMatchObject({ level: "ARCHIVE", by: "join" });
    expect(total(state, cam("c", "f1"))).toMatchObject({ level: "MON", by: "max" });
  });
  it("исключение одной роли не отнимает того, что даёт другая", () => {
    const cut = edit.setObjectLevel("grd", "c", "cam", "FORBID")(both);
    expect(total(cut, cam("c", "f1")).level).toBe("ONLY_ARCHIVE");
  });
  it("без действующих ролей ничего нет", () => {
    expect(total(edit.patchUsers("ivan", () => ({ enabled: false }))(state), cam("c", "f1"))).toMatchObject({
      level: "FORBID",
      by: "none",
    });
    expect(total(state, cam("c"), "root").by).toBe("admin");
  });
});

describe("сроки и группы", () => {
  it("день окончания ещё действует", () => {
    const s = edit.assign("ivan", "grd", today)(state);
    expect(activeRoles(s, person(s, "ivan"), today)).toHaveLength(1);
    expect(activeRoles(s, person(s, "ivan"), "2026-06-16")).toHaveLength(0);
    expect(canSignIn(s, person(s, "ivan"), "2026-06-16")).toBe(false);
  });
  it("из личного и группового сроков действует поздний, бессрочный — сильнее всех", () => {
    const add = (rolesUntil: string | null) =>
      edit.together(
        edit.assign("ivan", "grd", "2026-06-01"),
        edit.addGroup(group({ roleIds: ["grd"], memberIds: ["ivan"], rolesUntil })),
      )(state);
    expect(roleEnd(add("2026-07-01"), ivan, "grd")).toBeNull();
    const s = add("2026-07-01");
    expect(roleEnd(s, person(s, "ivan"), "grd")).toBe("2026-07-01");
    const forever = add(null);
    expect(roleEnd(forever, person(forever, "ivan"), "grd")).toBeNull();
  });
  it("кто не входил, забыт по дате создания", () => {
    expect(isStale(edit.newUser("x", { createdDate: "2026-06-01" }), today, 90)).toBe(false);
    expect(isStale(edit.newUser("x"), today, 90)).toBe(true);
  });
});

describe("самоблокировка", () => {
  const check = (change: edit.Change, me = "root", from = state) => lockout(from, change(from), me, today);
  const withSecond = edit.addUser(edit.newUser("two", { id: "two", roleIds: ["adm"] }))(state);
  it("последнего администратора не снять, не выключить, не ограничить сроком", () => {
    expect(check(edit.unassign("root", "adm"))).toBe("noAdmin");
    expect(check(edit.patchUsers("root", () => ({ enabled: false })))).toBe("noAdmin");
    expect(check(edit.assign("root", "adm", "2030-01-01"))).toBe("noAdmin");
    expect(check(edit.patchUsers("root", () => ({ expiresDate: "2030-01-01" })))).toBe("noAdmin");
    expect(check(edit.deleteUsers(["root"]), "ivan")).toBe("noAdmin");
  });
  it("свои права администратора и вход не отнять и при другом администраторе", () => {
    expect(check(edit.unassign("root", "adm"), "root", withSecond)).toBe("notAdmin");
    expect(
      check(
        edit.patchUsers("root", () => ({ enabled: false })),
        "root",
        withSecond,
      ),
    ).toBe("self");
    expect(check(edit.deleteUsers(["root"]), "root", withSecond)).toBe("self");
    expect(check(edit.unassign("two", "adm"), "root", withSecond)).toBeNull();
  });
  it("администратор через группу: группу не удалить и не дать ей срок", () => {
    const s = edit.together(
      edit.addGroup(group({ roleIds: ["adm"], memberIds: ["root"] })),
      edit.unassign("root", "adm"),
    )(state);
    expect(lockout(state, s, "root", today)).toBeNull();
    expect(check(edit.deleteGroup("g", "root"), "root", s)).toBe("noAdmin");
    expect(
      check(
        edit.patchGroups("g", () => ({ rolesUntil: "2030-01-01" })),
        "root",
        s,
      ),
    ).toBe("noAdmin");
    expect(check(edit.removeMembers("g", ["root"]), "root", s)).toBe("noAdmin");
  });
  it("встроенную роль не удалить", () => {
    expect(deleteRoles(["adm"], [], "")(state).roles).toHaveLength(2);
  });
});

describe("черновик поверх чужой правки", () => {
  it("свои правки остаются, чужие приходят", () => {
    const mine = edit.together(
      edit.setFolderLevel("grd", "f2", "cam", "FULL"),
      edit.patchUsers("ivan", () => ({ name: "Иван" })),
    )(state);
    const theirs = edit.together(
      edit.setFolderLevel("grd", "f11", "cam", "FORBID"),
      edit.patchUsers("ivan", () => ({ email: "i@x.ru" })),
      edit.assign("ivan", "adm"),
    )(state);
    const now = rebase(state, mine, theirs);
    expect(now.roles[1]?.folderAccess).toEqual({ ...theirs.roles[1]?.folderAccess, f2: { cam: "FULL" } });
    expect(person(now, "ivan")).toMatchObject({ name: "Иван", email: "i@x.ru", roleIds: ["grd", "adm"] });
    expect(changesOf(theirs, now, true).map((c) => `${c.kind} ${c.id}`)).toEqual(["role grd", "user ivan"]);
  });
  it("снятое мной не возвращается, удалённое другим исчезает вместе со ссылками", () => {
    const mine = edit.together(
      edit.unassign("ivan", "grd"),
      edit.addUser(edit.newUser("new", { roleIds: ["grd"] })),
    )(state);
    const theirs = edit.patchUsers("ivan", () => ({ name: "Иван" }))(state);
    expect(person(rebase(state, mine, theirs), "ivan").roleIds).toEqual([]);
    const gone = rebase(state, mine, deleteRoles(["grd"], [], "")(state));
    expect(gone.roles.map((r) => r.id)).toEqual(["adm"]);
    expect(gone.users.map((u) => [u.login, u.roleIds])).toEqual([
      ["root", ["adm"]],
      ["ivan", []],
      ["new", []],
    ]);
  });
  it("моё удаление держится, применённое на сервере — уже не правка", () => {
    const mine = edit.deleteUsers(["ivan"])(state);
    expect(rebase(state, mine, edit.patchUsers("ivan", () => ({ name: "Иван" }))(state)).users).toHaveLength(1);
    expect(isChanged(mine, rebase(state, mine, mine))).toBe(false);
  });
});

describe("изменения для сервера", () => {
  it("только изменённое; порядок и пустое не значат ничего", () => {
    expect(isChanged(state, edit.patchUsers("ivan", (u) => ({ roleIds: [...u.roleIds] }))(state))).toBe(false);
    expect(equal({ a: ["x", "y"], b: {} }, { a: ["y", "x"] })).toBe(true);
    expect(equal({ enabled: true }, { enabled: false })).toBe(false);
  });
  it("исключения — своими строками, снятое — null", () => {
    const one = edit.setObjectLevel("grd", "c", "cam", "FULL")(state);
    expect(changesOf(state, one, true)).toEqual([
      { kind: "roleObject", id: "grd", op: "set", value: { objectId: "c", levels: { cam: "FULL" } } },
    ]);
    expect(changesOf(one, state, true)[0]?.value).toEqual({ objectId: "c", levels: null });
  });
  it("удаление роли снимает её у людей; роли идут раньше людей", () => {
    const s = edit.together(edit.addRole(edit.newRole("Новая", { id: "new" })), deleteRoles(["grd"], [], ""))(state);
    expect(changesOf(state, s, true).map((c) => [c.kind, c.id, c.op])).toEqual([
      ["role", "new", "set"],
      ["role", "grd", "delete"],
      ["user", "ivan", "set"],
    ]);
  });
  it("того, что ведёт сервер, в запросе нет, пароль есть", () => {
    const s = edit.patchUsers("ivan", () => ({ password: "secret1!", hasPassword: true, passwordByAdmin: false }))(
      state,
    );
    const value = changesOf(state, s, true)[0]?.value;
    expect(value).toMatchObject({ password: "secret1!" });
    expect(value).not.toHaveProperty("hasPassword");
  });
  it("управление правами без своего выбора следует за функцией", () => {
    const s = edit.patchGlobal("grd", () => ({ feat: ["USERS_RIGHTS_SETUP"] }))(state);
    expect(changesOf(state, s, false)[0]?.value).toMatchObject({ global: { ur: "ALL" } });
    expect(changesOf(state, s, true)[0]?.value).toMatchObject({ global: { ur: "NO" } });
  });
  it("история ячеек — было и стало", () => {
    const s = edit.together(
      edit.setFolderLevel("grd", "f1", "cam", ""),
      edit.setFolderLevel("grd", "f2", "cam", "FULL"),
    )(state);
    // Последняя правка — первой, как в старой
    expect(cellHistoryOf(state, s)).toEqual([
      { roleId: "grd", key: "f2", field: "cam", from: null, to: "FULL" },
      { roleId: "grd", key: "f1", field: "cam", from: "MON", to: null },
    ]);
  });
});

describe("группа каталога", () => {
  const source = { catalogId: "cat", dn: "CN=x", kind: "group", status: "never", at: null, message: "" } as const;
  const connected = edit.connectGroup(group({ source }), ["IVAN", "new"], today)(state);
  it("знакомые входят в группу, новых заводит", () => {
    expect(connected.users.map((u) => u.login)).toEqual(["root", "ivan", "new"]);
    expect(connected.groups[0]?.memberIds).toEqual(["ivan", connected.users[2]?.id]);
  });
  it("уходит вместе с теми, кого завела и кто не входил", () => {
    const s = edit.deleteGroup("g", "root")(connected);
    expect(s.users.map((u) => u.login)).toEqual(["root", "ivan"]);
    const used = edit.patchUsers(connected.users[2]?.id ?? "", () => ({ lastLoginDate: today }))(connected);
    expect(edit.deleteGroup("g", "root")(used).users[2]).not.toHaveProperty("syncedGroupId");
  });
});

describe("каталог LDAP", () => {
  const catalog = {
    id: "cat",
    name: "corp.local",
    host: "dc1",
    port: 636,
    ssl: true,
    bindDn: "svc",
    hasPassword: true,
    baseDn: "DC=corp",
    filter: "",
    loginAttr: "",
    nameAttr: "",
    importOthers: false,
    schedule: { every: "day", at: "03:00", days: [1], tz: "UTC" },
    status: "ok",
    lastSyncAt: null,
    nextSyncAt: null,
    durationSec: 0,
    message: "",
    entries: [],
  } as const;
  const from: AccessState = {
    ...state,
    catalogs: [{ ...catalog, schedule: { ...catalog.schedule, days: [1] }, entries: [] }],
  };
  const words = { t: (id: string, values?: object) => `${id} ${JSON.stringify(values ?? {})}` } as unknown as Words;
  it("пароль уходит в запросе, в плане и «Истории» — без значения", () => {
    const to = edit.setCatalogPassword("cat", "Ldap-Secret-41")(from);
    expect(changesOf(from, to, true)[0]?.value).toMatchObject({ password: "Ldap-Secret-41" });
    expect(planOf(from, to, words).map((l) => l.text)).toEqual(['access.plan.catalogPassword {"name":"corp.local"}']);
  });
  it("пустой пароль — правки нет", () => {
    const typed = edit.setCatalogPassword("cat", "x")(from);
    const cleared = edit.setCatalogPassword("cat", "")(typed);
    expect(isChanged(from, typed)).toBe(true);
    expect(isChanged(from, cleared)).toBe(false);
    expect(cleared.catalogs[0]).not.toHaveProperty("password");
  });
  describe("черновик с паролем", () => {
    const typed = (password: string) => edit.setCatalogPassword("cat", password);
    const start = (draft: AccessState) => accessDraft.setState({ edit: { base: from, draft } });
    const draftPassword = () => accessDraft.getState().edit?.draft.catalogs[0]?.password;
    afterEach(dropAccessDraft);
    it("другой изменил каталог — пароль остаётся, его правка тоже", () => {
      start(typed("A")(from));
      const fresh = edit.patchCatalog("cat", () => ({ host: "dc2" }))(from);
      expect(settleDraft(fresh)).toBe(false);
      expect(accessDraft.getState().edit?.draft.catalogs[0]).toMatchObject({ host: "dc2", password: "A" });
    });
    it("применили — пароля в черновике нет; набранное после отправки остаётся", () => {
      const sent = typed("A")(from);
      const server: AccessState = { ...from, catalogs: [...from.catalogs] };
      start(sent);
      settleSent(sent, server);
      expect(accessDraft.getState().edit).toBeNull();
      start(typed("B")(from));
      settleSent(sent, server);
      expect(draftPassword()).toBe("B");
    });
  });
  it("имя, подключение и пароль — разные строки плана", () => {
    const to = edit.together(
      edit.patchCatalog("cat", () => ({ name: "new.local", port: 389, ssl: false })),
      edit.setCatalogPassword("cat", "x"),
    )(from);
    expect(planOf(from, to, words).map((l) => l.text.split(" ")[0])).toEqual([
      "access.plan.catalogRenamed",
      "access.plan.catalogConnection",
      "access.plan.catalogPassword",
    ]);
  });
});

describe("план и последствия", () => {
  const words: Words = {
    t: (id: string, values?: object) => `${id} ${JSON.stringify(values ?? {})}`,
    date: (d) => d,
    cls: (c) => c,
    level: (_, l) => l ?? "-",
    place: (k) => k,
    placeOf: (k) => k,
    rights: () => "",
    label: (_, code) => code,
  };
  const ids = (to: AccessState, from = state) => planOf(from, to, words).map((l) => l.text.split(" ")[0]);
  it("по строке на правку", () => {
    const s = edit.together(
      edit.setFolderLevel("grd", "f2", "cam", "FULL"),
      edit.patchUsers("ivan", () => ({ enabled: false, name: "Иван" })),
      edit.addGroup(group({ memberIds: ["ivan"] })),
    )(state);
    expect(ids(s)).toEqual([
      "access.plan.roleFolders",
      "access.plan.userOff",
      "access.plan.userCard",
      "access.plan.newGroup",
    ]);
  });
  it("права роли — что было и что станет", () => {
    const s = edit.patchRole("grd", (r) => ({
      global: { ...r.global, feat: [...r.global.feat, "EXPORT"].slice(1), map: "VIEW", depth: 48 },
      kindAccess: { ...r.kindAccess, cam: "FULL", mic: "LISTEN" },
    }))(state);
    const [from, to] = [state, s].map((x) => x.roles.find((r) => r.id === "grd"));
    expect(from && to && rightsChange(from, to, words)).toMatchInlineSnapshot(`
      [
        "+ EXPORT",
        "− WEB_UI_LOGIN",
        "map: FORBID → VIEW",
        "access.role.plan.depth {"from":"access.noLimit {}","to":"access.role.depth.d {\\"n\\":2}"}",
        "cam: FORBID → FULL",
        "mic: - → LISTEN",
      ]
    `);
  });
  it("одна правка у многих — одна строка и запись в историю каждого", () => {
    const many = edit.together(
      ...Array.from({ length: 7 }, (_, i) => edit.addUser(edit.newUser(`u${i}`, { id: `u${i}` }))),
    )(state);
    const s = edit.assign(
      many.users.slice(2).map((u) => u.id),
      "grd",
    )(many);
    expect(ids(s, many)).toEqual(["access.plan.mass.add"]);
    const history = historyOf(planOf(many, s, words), s);
    expect(history).toHaveLength(8);
    expect(history.at(-1)).toMatchObject({ roleId: "grd" });
  });
  it("кто потеряет вход, что перестанет видеть", () => {
    const targets = [cam("a", "f1"), cam("b", "f2")];
    const cut = edit.setFolderLevel("grd", "f1", "cam", "FORBID")(state);
    expect(impactOf(world, state, cut, targets)).toMatchObject([
      { user: { login: "ivan" }, lose: 1, gain: 0, out: false },
    ]);
    const off = edit.patchUsers("ivan", () => ({ enabled: false }))(state);
    expect(impactOf(world, state, off, targets)).toMatchObject([{ out: true, lose: 0 }]);
    expect(impactOf(world, state, edit.deleteUsers(["ivan"])(state), targets)).toMatchObject([{ deleted: true }]);
    expect(impactOf(world, state, edit.patchUsers("ivan", () => ({ name: "Иван" }))(state), targets)).toEqual([]);
  });
});

describe("проверка", () => {
  const find = (s: AccessState) => issuesOf(world, s, { staleDays: 90, soonDays: 7, myId: "root" }).map((i) => i.key);
  it("находит забытое и просроченное", () => {
    expect(find(state)).toEqual(["oneAdmin"]);
    const s = edit.together(
      edit.assign("ivan", "grd", "2026-06-01"),
      edit.addRole(edit.newRole("Пустая", { id: "nil" })),
      edit.addGroup(group({})),
    )(state);
    expect(new Set(find(s))).toEqual(
      new Set(["oneAdmin", "noRoles:ivan", "role:grd:ivan", "unused:nil", "empty:nil", "noRoles:g", "noMembers:g"]),
    );
  });
});

describe("черновик и чужие правки", () => {
  const named = (name: string, email = "") => edit.patchUsers("ivan", () => ({ name, email }))(state);
  const start = (draft: AccessState) => accessDraft.setState({ edit: { base: state, draft } });
  const draftOf = () => accessDraft.getState().edit?.draft;

  it("разные поля складываются молча", () => {
    start(named("Иван"));
    expect(settleDraft(named("", "i@example.com"))).toBe(false);
    expect(draftOf() && person(draftOf() as AccessState, "ivan")).toMatchObject({
      name: "Иван",
      email: "i@example.com",
    });
  });
  it("одно поле — столкновение, но один раз", () => {
    start(named("Иван"));
    const server = named("Пётр");
    expect(settleDraft(server)).toBe(true);
    expect(settleDraft(server)).toBe(false);
  });
  it("удалил то, что изменили, и изменил то, что удалили", () => {
    const gone = edit.deleteUsers(["ivan"])(state);
    start(gone);
    expect(settleDraft(named("Пётр"))).toBe(true);
    start(named("Иван"));
    expect(settleDraft(gone)).toBe(true);
    expect(draftOf()).toBeUndefined();
  });
  it("сделали то же самое — черновика нет", () => {
    start(named("Иван"));
    expect(settleDraft(named("Иван"))).toBe(false);
    expect(draftOf()).toBeUndefined();
  });
  it("после записи остаётся только то, что правили позже", () => {
    const sent = named("Иван");
    start(named("Иван", "later@example.com"));
    settleSent(sent, named("Иван"));
    expect(draftOf() && person(draftOf() as AccessState, "ivan").email).toBe("later@example.com");
    start(sent);
    settleSent(sent, named("Иван"));
    expect(draftOf()).toBeUndefined();
  });
});
