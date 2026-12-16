import { describe, expect, it } from "vitest";
import { changesOf, isChanged } from "./changes";
import { bareAfter, holdersOf, moveRole, takeAndDelete, takeRoles } from "./dropRoles";
import { assign, deleteUsers, emptyRights, newGroup, newRole, newUser } from "./edits";
import { lockout } from "./guard";
import { freeLogin, loginRules, NO_LOGIN_RULES } from "./loginRules";
import { rebase } from "./merge";
import { userOf, type AccessState } from "./model";
import { checkImport, importChange } from "./userImport";

const state: AccessState = {
  roles: [
    newRole("Администратор", { id: "adm", global: { ...emptyRights(), unr: true } }),
    newRole("Охрана", { id: "grd" }),
    newRole("Оператор", { id: "opr" }),
  ],
  users: [
    newUser("root", { id: "root", roleIds: ["adm", "grd"], builtin: true }),
    newUser("boss", { id: "boss", roleIds: ["adm"] }),
    newUser("ivan", { id: "ivan", roleIds: ["grd"], roleUntil: { grd: "2027-01-01" } }),
    newUser("olga", { id: "olga", roleIds: ["grd"] }),
  ],
  groups: [{ ...newGroup({ name: "Смена", memberIds: ["olga"], roleIds: ["opr"] }), id: "g1" }],
  catalogs: [],
};
const roles = (s: AccessState, id: string) => userOf(s, id)?.roleIds;

describe("снять роли", () => {
  it("встроенный администратор остаётся со своей ролью, срок уходит вместе с ролью", () => {
    const after = takeRoles(["root", "ivan"], ["adm", "grd"])(state);
    expect(roles(after, "root")).toEqual(["adm"]);
    expect(userOf(after, "ivan")).toMatchObject({ roleIds: [], roleUntil: {} });
    expect(holdersOf(state, ["root"], ["adm"])).toEqual([]);
  });
  it("без ролей остаётся только тот, у кого нет и групповой", () => {
    expect(bareAfter(state, ["ivan", "olga"], ["grd"]).map((u) => u.id)).toEqual(["ivan"]);
  });
  it("удаляет только названных и только тех, кто остался без ролей", () => {
    const after = takeAndDelete(["ivan", "olga"], ["grd"], ["ivan", "olga"])(state);
    expect(after.users.map((u) => u.id)).toEqual(["root", "boss", "olga"]);
    expect(takeAndDelete(["ivan"], ["grd"], [])(state).users).toHaveLength(4);
  });
  it("смена роли не переносит прежний срок и не трогает тех, у кого роли нет", () => {
    const after = moveRole(["ivan", "boss"], "grd", "opr", null)(state);
    expect(userOf(after, "ivan")).toMatchObject({ roleIds: ["opr"], roleUntil: {} });
    expect(roles(after, "boss")).toEqual(["adm"]);
  });
});

describe("удаление из-за последней роли и чужая правка до «Применить»", () => {
  const draft = takeAndDelete(["ivan"], ["grd"], ["ivan"])(state);
  it("другая роль на сервере возвращает пользователя без снятой роли", () => {
    let kept = 0;
    const fresh = assign("ivan", "opr")(state);
    const after = rebase(state, draft, fresh, undefined, (n) => (kept = n));
    expect(kept).toBe(1);
    expect(userOf(after, "ivan")).toMatchObject({ roleIds: ["opr"], roleUntil: {} });
    expect(after.bare).toBeUndefined();
  });
  it("другая чужая правка удаления не отменяет, и память о нём остаётся", () => {
    const fresh = assign("boss", "opr")(state);
    const after = rebase(state, draft, fresh);
    expect(userOf(after, "ivan")).toBeUndefined();
    expect(userOf(rebase(fresh, after, assign("ivan", "opr")(fresh)), "ivan")?.roleIds).toEqual(["opr"]);
  });
  it("обычное удаление новая роль не отменяет", () => {
    const after = rebase(state, deleteUsers(["ivan"])(state), assign("ivan", "opr")(state));
    expect(userOf(after, "ivan")).toBeUndefined();
  });
  it("серверу память не уходит и правкой не считается", () => {
    expect(changesOf(state, draft, true)).toEqual([{ kind: "user", id: "ivan", op: "delete" }]);
    expect(isChanged(state, { ...state, bare: { ivan: ["grd"] } })).toBe(false);
  });
});

describe("встроенный пользователь", () => {
  const why = (after: AccessState) => lockout(state, after, "boss", "2026-06-15");
  it("его не удалить и роль «Администратор» не снять, другую роль — можно", () => {
    expect(why(deleteUsers(["root"])(state))).toBe("builtin");
    expect(why(takeRoles(["root"], ["grd"])(state))).toBeNull();
  });
  it("импорт называет ошибкой только его строку", () => {
    const rules = { header: true, existing: "update", sessions: true, roleUntil: true, groups: true } as const;
    const { rows } = checkImport(state, "login;roles\nroot;Охрана\nivan;Оператор\nnew1;Охрана", {
      ...rules,
      today: "2026-06-15",
      myId: "boss",
    });
    expect(rows.map((r) => r.status)).toEqual(["err", "upd", "new"]);
    expect(rows[0]?.notes[0]?.text).toBe("access.lockout.builtin");
    expect(why(importChange(rows)(state))).toBeNull();
  });
});

describe("требования к логину", () => {
  const rules = { minLength: 8, minDigits: 2, notRoleName: true };
  it("называет каждое и говорит, выполнено ли", () => {
    expect(loginRules(NO_LOGIN_RULES, "a", state.roles)).toEqual([]);
    expect(loginRules(rules, " оператор ", state.roles).map((r) => r.ok)).toEqual([true, false, false]);
    expect(loginRules(rules, "worker12", state.roles).every((r) => r.ok)).toBe(true);
  });
  it("свободный логин выполняет требования и не занят", () => {
    expect(freeLogin([{ login: "user1" }], NO_LOGIN_RULES)).toBe("User2");
    expect(freeLogin([{ login: "User0001" }], rules, state.roles)).toBe("User0002");
  });
});
