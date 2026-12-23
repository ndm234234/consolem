import { describe, expect, it } from "vitest";
import { loginProblem, makePassword, passwordProblem } from "./checks";
import { decode, parseCsv, parseDate, separatorOf, usersCsv } from "./csv";
import { addGroup, newGroup, newRole, newUser, together, emptyRights } from "./edits";
import { lossOf } from "./loss";
import { checkImport, importChange, importSummary, type ImportRules } from "./userImport";
import { userOf, type AccessState } from "./model";

const state: AccessState = {
  roles: [
    newRole("Админ", { id: "adm", global: { ...emptyRights(), unr: true } }),
    newRole("Охрана", { id: "grd", global: { ...emptyRights(), feat: ["WEB_UI_LOGIN"] } }),
  ],
  users: [
    newUser("root", { id: "root", roleIds: ["adm"] }),
    newUser("ivan", { id: "ivan", name: "Иван", roleIds: ["grd"], roleUntil: { grd: "2027-01-01" } }),
  ],
  groups: [],
  catalogs: [],
};

describe("CSV", () => {
  it("разделитель, кавычки и номера строк", () => {
    expect(separatorOf("login,name\na,b")).toBe(",");
    expect(separatorOf('login;name\na;"x;y"')).toBe(";");
    expect(parseCsv('a;"x\n""y"""\n\nb;c', ";").rows).toEqual([
      { line: 1, cells: ["a", 'x\n"y"'] },
      { line: 4, cells: ["b", "c"] },
    ]);
    expect(parseCsv('a;"x', ";").openQuote).toBe(1);
  });
  it("даты и кодировка", () => {
    expect(parseDate("1.2.2027")).toBe("2027-02-01");
    expect(parseDate("2027-02-30")).toBeNull();
    expect(decode(new Uint8Array([0xc8, 0xe2, 0xe0, 0xed])).text).toBe("Иван");
  });
  it("выгрузка обезвреживает формулы и читается обратно", () => {
    const evil = { ...state, users: [newUser("u", { name: "=1+1;", roleIds: ["grd"] })] };
    const text = usersCsv(evil, evil.users);
    expect(text).toContain(`"'=1+1;"`);
    const back = importChange(checkImport(state, text, rules).rows)(state);
    expect(back.users.at(-1)).toMatchObject({ login: "u", name: "=1+1;", roleIds: ["grd"] });
  });
});

const rules: ImportRules = {
  header: true,
  existing: "update",
  sessions: true,
  roleUntil: true,
  groups: true,
  today: "2026-06-15",
  myId: "root",
};
describe("импорт пользователей", () => {
  const check = (text: string, more: Partial<ImportRules> = {}) => checkImport(state, text, { ...rules, ...more });
  it("новые, обновлённые, пропущенные и ошибочные строки", () => {
    const text = "login;name;roles;role_until\nnew;Н;Охрана;Охрана=01.02.2027\nIVAN;Пётр;;\nx;;Нет;\nnew;;;\nroot;;;";
    const { rows, columns } = check(text);
    expect(columns).toEqual(["login", "name", "roles", "role_until"]);
    expect(rows.map((r) => r.status)).toEqual(["new", "upd", "err", "err", "err"]);
    const after = importChange(rows)(state);
    expect(after.users.find((u) => u.login === "new")?.roleUntil).toEqual({ grd: "2027-02-01" });
    // Пустая ячейка значения не меняет
    expect(userOf(after, "ivan")).toMatchObject({ name: "Пётр", roleIds: ["grd"], roleUntil: { grd: "2027-01-01" } });
    expect(importSummary(state, after)).toMatchObject({ added: [{ login: "new" }], lostRoles: 0 });
    expect(check(text, { existing: "skip" }).rows[1]?.status).toBe("skip");
  });
  it("без сроков назначений и групп их столбцы не читаются", () => {
    const text = "login;roles;role_until;groups\nnew;Охрана;Охрана=01.02.2027;Нет такой";
    const { rows } = check(text, { roleUntil: false, groups: false });
    expect(rows.map((r) => r.status)).toEqual(["new"]);
    const made = importChange(rows)(state).users.find((u) => u.login === "new");
    expect(made).toMatchObject({ roleIds: ["grd"], roleUntil: {} });
  });
  it("прошедшая дата, чужой формат и файл без логина не проходят", () => {
    expect(check("login;account_until\na;2020-01-01\nb;вчера").rows.map((r) => r.status)).toEqual(["err", "err"]);
    expect(check("имя\nа").fatal?.text).toBe("access.import.noLogin");
    expect(check("login").fatal?.text).toBe("access.import.onlyHead");
  });
  it("последнего бессрочного администратора импорт не отнимет", () => {
    const two = { ...state, users: [...state.users, newUser("boss", { id: "boss", roleIds: ["adm"] })] };
    const alone = { ...two, users: two.users.filter((u) => u.id !== "root") };
    const text = "login;roles\nboss;Охрана";
    expect(checkImport(two, text, rules).rows[0]?.status).toBe("upd");
    expect(checkImport(alone, text, { ...rules, myId: "ivan" }).rows[0]?.status).toBe("err");
  });
});

describe("проверки полей", () => {
  it("логин и пароль", () => {
    expect(loginProblem("ROOT", state)).toBe("access.loginTaken");
    expect(loginProblem("a b", state)).toBe("access.badLogin");
    const policy = { minLength: 8, letter: true, digit: true, notLogin: true };
    expect(passwordProblem(policy, "ivan12345", "ivan")).toBe("access.password.bad");
    for (let i = 0; i < 50; i++) expect(passwordProblem(policy, makePassword(12), "ivan")).toBeNull();
  });
  it("что потеряют участники удалённой группы", () => {
    const now = together(addGroup({ ...newGroup({ name: "Г" }), id: "g", memberIds: ["ivan"], roleIds: ["adm"] }))(
      state,
    );
    expect(lossOf(now, { ...now, groups: [] }, rules.today)).toMatchObject({ users: 1, noSignIn: 0, removed: 0 });
  });
});
