import { describe, expect, it } from "vitest";
import type { ReferenceAccess, UnitKind } from "../../core/api/gen/contract.schemas";
import { changesOf } from "./changes";
import { depthHours, depthIn, depthText, depthUnit } from "./depth";
import { emptyRights, newGroup, newRole, newUser, patchRole } from "./edits";
import { rulesOf } from "./levels";
import { rebase } from "./merge";
import { type AccessRole, type AccessState } from "./model";
import { planOf } from "./plan";
import { baseRights, hiddenFolders } from "./roleBase";
import { deletable, deleteRoles, leftBare, losers, unguarded } from "./roleDelete";
import { offeredName, renameProblem } from "./roleName";
import { signInChanged } from "./signIn";
import type { Words } from "./words";

const t = ((key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key)) as Words["t"];
const reference = {
  features: ["WEB_UI_LOGIN", "EXPORT", "USERS_RIGHTS_SETUP"],
  levels: {
    cam: ["FORBID", "MON", "FULL"],
    mic: ["FORBID", "MON"],
    map: ["FORBID", "VIEW", "SCALE"],
    bm: ["NO", "EDIT"],
    ur: ["NO", "DEV", "ALL"],
  },
  defaults: [{ key: "cam", levels: "cam" }],
  globals: [
    { key: "map", levels: "map" },
    { key: "bm", levels: "bm" },
  ],
  roleTemplates: [],
  folderFields: ["cam", "mic"],
  visibleFrom: {},
} as unknown as ReferenceAccess;
// Класс, который объявил вид, а не справочник
const gate = { kind: "gate", access: { class: "gate", levels: ["no", "open"] }, parents: ["x"] } as unknown as UnitKind;
const rules = rulesOf(reference, new Map([["gate", gate]]));

const admin = newRole("Администратор", {
  id: "adm",
  comment: "Встроенная",
  global: { ...emptyRights(), unr: true, depth: 5 },
});
const operator: AccessRole = {
  ...newRole("Оператор"),
  id: "opr",
  comment: "Пост 1",
  scheduleId: "night",
  supervision: { roleId: "adm", login: true, export: true },
  global: {
    unr: false,
    feat: ["WEB_UI_LOGIN", "EXPORT"],
    ur: "DEV",
    map: "VIEW",
    alert: "FULL",
    bm: "EDIT",
    depth: 8,
    restr: { watermark: true },
  },
  kindAccess: { cam: "MON", gate: "open" },
  folderAccess: {
    top: { cam: "FULL" },
    mixed: { cam: "MON", mic: "MON" },
    deep: { cam: "FULL" },
    other: { mic: "MON" },
  },
  objectAccess: { c1: { cam: "FORBID" }, c2: { cam: "FULL", mic: "MON" } },
  spread: [{ cluster: "B" }] as unknown as NonNullable<AccessRole["spread"]>,
};
const guard = newRole("Охрана", { id: "grd" });
const empty: AccessState = { roles: [admin, operator, guard], users: [], groups: [], catalogs: [] };

describe("копия роли", () => {
  const copy = baseRights(empty, reference, rules, "role:opr");
  it("берёт все права, расписание, подтверждение, папки и исключения", () => {
    const { global, kindAccess, folderAccess, objectAccess, scheduleId, loginSchedule, supervision, comment } =
      operator;
    expect(copy).toMatchObject({
      global,
      kindAccess,
      folderAccess,
      objectAccess,
      scheduleId,
      loginSchedule,
      supervision,
      comment,
    });
  });
  it("не берёт номер и расхождение по кластерам", () => {
    expect(copy.id).not.toBe(operator.id);
    expect(copy.spread).toBeUndefined();
  });
  it("старый код расписания берёт, а поля scheduleId у системы без него не заводит", () => {
    const old = { ...guard, loginSchedule: 2 };
    const made = baseRights({ ...empty, roles: [old] }, reference, rules, "role:grd");
    expect(made.loginSchedule).toBe(2);
    expect("scheduleId" in made).toBe(false);
  });
  it("администратор — наибольшие уровни и все функции, но не статус, запреты и глубина", () => {
    const made = baseRights(empty, reference, rules, "role:adm");
    expect(made.global).toEqual({
      unr: false,
      feat: reference.features,
      ur: "ALL",
      map: "SCALE",
      alert: "FORBID",
      bm: "EDIT",
      depth: 0,
      restr: {},
    });
    expect(made.kindAccess).toEqual({ cam: "FULL", gate: "open" });
    expect([made.folderAccess, made.objectAccess]).toEqual([{}, {}]);
  });
  it("считает папки, права на которые мастер не показывает", () => {
    expect(hiddenFolders(operator, new Set(["top", "mixed", "other"]))).toBe(3);
    expect(hiddenFolders(operator, new Set(["top", "mixed", "other", "deep"]))).toBe(2);
    expect(hiddenFolders(guard, new Set())).toBe(0);
  });
});

describe("имя роли", () => {
  const ru = ((key: string, v: { n?: number; name?: string } = {}) =>
    ({
      "access.role.name.new": `Роль ${v.n ?? ""}`,
      "access.role.name.copy": `${v.name ?? ""} (копия)`,
      "access.role.name.copyN": `${v.name ?? ""} (копия ${v.n ?? ""})`,
    })[key]) as unknown as Words["t"];
  const named = (...names: string[]) => ({ ...empty, roles: [operator, ...names.map((x) => newRole(x))] });
  it("первое свободное; регистр и пробелы не различают", () => {
    expect(offeredName(named(), "", ru)).toBe("Роль 1");
    expect(offeredName(named("роль 1 ", "Роль 3"), "", ru)).toBe("Роль 2");
    expect(offeredName(named(), "tpl:operator", ru)).toBe("Роль 1");
  });
  it("копия — по имени роли", () => {
    expect(offeredName(named(), "role:opr", ru)).toBe("Оператор (копия)");
    expect(offeredName(named("ОПЕРАТОР (копия)"), "role:opr", ru)).toBe("Оператор (копия 2)");
  });
  it("пустое и занятое другой ролью не годятся, своё — годится", () => {
    expect(renameProblem(empty, "opr", "  ")).toBe("access.role.name.empty");
    expect(renameProblem(empty, "opr", " охрана ")).toBe("access.roleTaken");
    expect(renameProblem(empty, "opr", "оператор")).toBeNull();
  });
});

describe("глубина архива", () => {
  it("целые сутки — в днях, остальное — в часах", () => {
    expect([depthUnit(720), depthIn(720, "d")]).toEqual(["d", 30]);
    expect([depthUnit(8), depthIn(8, "h")]).toEqual(["h", 8]);
  });
  it("8 часов в днях не округляются", () => {
    expect(depthIn(8, "d")).toBeNull();
  });
  it("читает только целое неотрицательное число; пусто — без ограничения", () => {
    expect([depthHours("2", "d"), depthHours(" 8 ", "h"), depthHours("", "d"), depthHours("0", "h")]).toEqual([
      48, 8, 0, 0,
    ]);
    for (const bad of ["-1", "1.5", "1,5", "1e3", "abc", "9".repeat(20)]) expect(depthHours(bad, "h")).toBeNull();
  });
  it("словами — часы не превращаются в 0 дней", () => {
    expect(depthText(8, t)).toBe('access.role.depth.h {"n":8}');
    expect(depthText(720, t)).toBe('access.role.depth.d {"n":30}');
    expect(depthText(0, t)).toBe("access.noLimit");
  });
});

describe("удаление ролей", () => {
  const person = (id: string, roleIds: string[], more: object = {}) => newUser(id, { id, roleIds, ...more });
  const state: AccessState = {
    roles: [
      admin,
      { ...operator, supervision: { roleId: null, login: false, export: false } },
      guard,
      newRole("Пост", { id: "pst" }),
    ],
    users: [
      person("me", ["adm", "pst"]),
      person("both", ["opr", "grd"]),
      person("spare", ["opr", "pst"]),
      person("viaGroup", ["opr"]),
      person("inGroup", []),
      person("ended", ["opr", "grd"], { roleUntil: { grd: "2020-01-01" } }),
      person("bare", ["opr"]),
      person("idle", []),
    ],
    groups: [
      { ...newGroup({ name: "Г1", roleIds: ["pst"], memberIds: ["viaGroup"] }), id: "g1" },
      { ...newGroup({ name: "Г2", roleIds: ["opr"], memberIds: ["inGroup", "spare"] }), id: "g2" },
    ],
    catalogs: [],
  };
  const logins = (list: readonly { login: string }[]) => list.map((u) => u.login);
  const left = (s: AccessState) => s.users.map((u) => u.id);

  it("права теряют и те, у кого роль через группу, каждый один раз", () => {
    expect(logins(losers(state, ["opr", "grd"]))).toEqual(["both", "spare", "viaGroup", "inGroup", "ended", "bare"]);
  });
  it("без ролей — у кого не остаётся ни личной, ни групповой; просроченная роль — тоже роль", () => {
    expect(logins(leftBare(state, ["opr"], "me"))).toEqual(["inGroup", "bare"]);
    expect(logins(leftBare(state, ["opr", "grd"], "me"))).toEqual(["both", "inGroup", "ended", "bare"]);
  });
  it("того, кто удаляет, среди них нет", () => {
    expect(logins(leftBare(state, ["opr"], "bare"))).toEqual(["inGroup"]);
  });
  it("встроенную и свою роль, личную и через группу, не удаляет", () => {
    expect(deletable(state, ["adm", "opr", "pst"], "me")).toEqual(["opr"]);
    expect(deletable(state, ["opr"], "inGroup")).toEqual([]);
    expect(deleteRoles(["adm", "pst"], ["me"], "me")(state)).toBe(state);
  });
  it("по умолчанию все люди остаются, а роли снимает и у групп", () => {
    const s = deleteRoles(["opr", "grd"], [], "me")(state);
    expect(s.roles.map((r) => r.id)).toEqual(["adm", "pst"]);
    expect(left(s)).toEqual(left(state));
    expect(s.users.find((u) => u.id === "ended")).toMatchObject({ roleIds: [], roleUntil: {} });
    expect(s.groups.map((g) => g.roleIds)).toEqual([["pst"], []]);
  });
  it("удаляет только названных; кто получил роль за время отсчёта — остаётся", () => {
    const named = ["inGroup", "bare"];
    const later = {
      ...state,
      users: state.users.map((u) => (u.id === "bare" ? { ...u, roleIds: ["opr", "pst"] } : u)),
    };
    const s = deleteRoles(["opr"], named, "me")(later);
    expect(left(s)).toEqual(["me", "both", "spare", "viaGroup", "ended", "bare", "idle"]);
    expect(s.groups.find((g) => g.id === "g2")?.memberIds).toEqual(["spare"]);
  });
  it("не удаляет того, кого не назвали, и того, у кого есть другая роль, даже если назвали", () => {
    const s = deleteRoles(["opr"], ["bare", "spare", "idle"], "me")(state);
    expect(left(s)).toEqual(["me", "both", "spare", "viaGroup", "inGroup", "ended", "idle"]);
  });
  it("удаляемая роль стала своей — остаётся и она, и её люди", () => {
    const later = { ...state, users: state.users.map((u) => (u.id === "me" ? { ...u, roleIds: ["adm", "opr"] } : u)) };
    const s = deleteRoles(["opr", "grd"], ["bare"], "me")(later);
    expect(s.roles.map((r) => r.id)).toEqual(["adm", "opr", "pst"]);
    expect(left(s)).toEqual(left(state));
  });
  describe("на сервере тем временем дали другую роль", () => {
    const draft = deleteRoles(["opr"], ["inGroup", "bare"], "me")(state);
    const settled = (fresh: AccessState, from = draft) => {
      let kept = 0;
      let clash = false;
      const s = rebase(
        state,
        from,
        fresh,
        () => (clash = true),
        (n) => (kept = n),
      );
      return { s, kept, clash, ids: left(s) };
    };
    const give = (id: string, roleId: string) => ({
      ...state,
      users: state.users.map((u) => (u.id === id ? { ...u, roleIds: [...u.roleIds, roleId] } : u)),
    });
    it("лично — пользователь остаётся с новой ролью, остальных удаление не бросает", () => {
      const { s, kept, clash, ids } = settled(give("bare", "pst"));
      expect([kept, clash]).toEqual([1, false]);
      expect(ids).toContain("bare");
      expect(ids).not.toContain("inGroup");
      expect(s.users.find((u) => u.id === "bare")?.roleIds).toEqual(["pst"]);
    });
    it("через его группу — остаётся и в группе", () => {
      const groups = state.groups.map((g) => (g.id === "g2" ? { ...g, roleIds: ["opr", "pst"] } : g));
      const { s, kept } = settled({ ...state, groups });
      expect(kept).toBe(1);
      expect(s.groups.find((g) => g.id === "g2")).toMatchObject({ roleIds: ["pst"] });
      expect(s.groups.find((g) => g.id === "g2")?.memberIds.sort()).toEqual(["inGroup", "spare"]);
    });
    it("дали тоже удаляемую роль или сменили имя — удаление остаётся", () => {
      const both = deleteRoles(["opr", "grd"], ["bare"], "me")(state);
      expect(settled(give("bare", "grd"), both).ids).not.toContain("bare");
      const users = state.users.map((u) => (u.id === "bare" ? { ...u, name: "Иван" } : u));
      expect(settled({ ...state, users })).toMatchObject({ kept: 0, clash: true });
    });
    it("того, кого удалили отдельно от ролей, новая роль не возвращает", () => {
      const alone = { ...state, users: state.users.filter((u) => u.id !== "bare") };
      expect(settled(give("bare", "pst"), alone)).toMatchObject({ kept: 0, clash: true });
    });
  });
  it("называет роли, которые потеряют подтверждение", () => {
    const boss = (id: string, roleId: string, login: boolean) =>
      newRole(id, { id, supervision: { roleId, login, export: false } });
    const s = {
      ...state,
      roles: [...state.roles, boss("a", "opr", true), boss("b", "opr", false), boss("c", "adm", true)],
    };
    expect(unguarded(s, ["opr"]).map((r) => r.id)).toEqual(["a"]);
    expect(unguarded(s, ["opr", "a"])).toEqual([]);
  });
});

describe("карточка роли", () => {
  const words = {
    t,
    supervised: true,
    schedule: (r: AccessRole) => r.scheduleId ?? `code ${r.loginSchedule}`,
    level: (_: string, x: string | null) => x ?? "",
    cls: (x: string) => x,
    label: (_: string, x: string) => x,
  } as unknown as Words;
  const to = patchRole("opr", () => ({ name: "Смена", comment: "", scheduleId: null }))(empty);
  it("имя и комментарий поменяли местами — план это видит", () => {
    const swapped = patchRole("opr", (r) => ({ name: r.comment, comment: r.name }))(empty);
    expect(planOf(empty, swapped, words)[0]?.text).toContain("access.role.plan.card");
  });
  it("план называет имя, комментарий и расписание: было → стало", () => {
    const [line] = planOf(empty, to, words);
    expect(line?.text).toContain('"name":"Оператор"');
    for (const part of [
      '{"from":"Оператор","to":"Смена"}',
      '{"from":"«Пост 1»","to":"access.role.plan.noComment"}',
      '{"from":"night","to":"code 0"}',
    ])
      expect(line?.text.replaceAll("\\", "")).toContain(part);
    expect(line?.text).not.toContain("access.role.plan.supervision");
  });
  it("«В любое время» снимает расписание явно: null уходит на сервер", () => {
    const [change] = changesOf(empty, to, true);
    expect(change).toMatchObject({ kind: "role", id: "opr", op: "set", value: { scheduleId: null, loginSchedule: 0 } });
  });
});

describe("условия входа в плане", () => {
  const state = { roles: [admin, operator], users: [], groups: [], catalogs: [] } as unknown as AccessState;
  const changed = (patch: Partial<AccessRole>) =>
    signInChanged(state, patchRole("opr", () => patch)(state)).map((r) => r.id);
  it("расписание и подтверждение входа их меняют", () => {
    expect(changed({ scheduleId: "never" })).toEqual(["opr"]);
    expect(changed({ scheduleId: null })).toEqual(["opr"]);
    expect(changed({ supervision: { roleId: null, login: true, export: true } })).toEqual(["opr"]);
  });
  it("комментарий и подтверждение одного экспорта — нет", () => {
    expect(changed({ comment: "Другой" })).toEqual([]);
    expect(changed({ supervision: { roleId: "adm", login: true, export: false } })).toEqual([]);
  });
});
