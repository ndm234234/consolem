import { beforeEach, expect, test, vi } from "vitest";
import type { Forms } from "./wizardStore";
import { NEW_USER } from "./newUserForm";
import { NO_ONE, type Who } from "./roleWho";

const tab = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  return kept;
});
const KEY = "cfg.wz.access";
/** Страницу загрузили заново: тот же человек, та же вкладка. */
const load = async () => {
  vi.resetModules();
  const { setUser } = await import("../../core/personal");
  const { leaveGuards } = await import("../../core/draft/leave");
  const store = await import("./wizardStore");
  setUser("u1");
  return { ...store, asks: () => [...leaveGuards].some((isDirty) => isDirty()) };
};
const user = (more: Partial<Forms["user"]>): Forms["user"] => ({
  ...{ ...NEW_USER, step: 2, touched: true, roleIds: ["adm"], until: "", login: "petrov" },
  ...more,
});
beforeEach(() => {
  tab.clear();
});

test("новый пользователь: пароля нет ни в браузере, ни в свёрнутом окне; мастер ждёт его на первом шаге", async () => {
  const first = await load();
  first.startWizard("user", user({ password: "Qw7zz9", again: "Qw7zz9" }));
  expect(first.asks()).toBe(true);
  expect(first.begun("user")).toMatchObject({ step: 2, password: "Qw7zz9" });
  expect(tab.get(KEY)).not.toContain("Qw7zz9");
  const lost = { step: 0, lost: true, login: "petrov", roleIds: ["adm"] };
  expect((await load()).begun("user")).toMatchObject(lost);
  first.closeWizard("user");
  expect(first.begun("user")).toMatchObject({ ...lost, password: "", again: "" });
});

test("пароль не вводили, или он у каталога: мастер остаётся на своём шаге", async () => {
  const { begun, closeWizard, startWizard } = await load();
  const forms = [user({}), user({ ldap: { catalogId: "corp", entry: null }, password: "Qw7zz9" })];
  for (const form of forms) {
    startWizard("user", form);
    closeWizard("user");
    expect(begun("user")).toMatchObject({ step: 2 });
    expect(begun("user")?.lost).toBeUndefined();
  }
});

test("импорт: текст с паролями — только в памяти страницы", async () => {
  const first = await load();
  const form = { step: 1, text: "petrov;Qw7zz9;p@example.org", file: "u.csv", encoding: "utf-8", header: true };
  first.startWizard("import", { ...form, existing: "skip", tried: false });
  first.closeWizard("import");
  expect(first.begun("import")).toMatchObject(form);
  expect(tab.get(KEY)).toBe("{}");
  expect(first.asks()).toBe(true);
  expect((await load()).begun("import")).toBeNull();
});

const role = (who: Partial<Who>): Forms["role"] => ({
  ...{ step: 3, base: "", offered: "Роль", touched: true, who: { ...NO_ONE, ...who } },
  role: { id: "r", name: "Роль" } as Forms["role"]["role"],
});

test("новая роль с новым пользователем: пароля нет ни в браузере, ни в свёрнутом окне; мастер ждёт его на «Кому»", async () => {
  const typed = { ...NEW_USER, login: "petrov", password: "Qw7zz9", again: "Qw7zz9" };
  const lost = { step: 2, who: { mode: "new", lost: true, user: { login: "petrov", password: "", again: "" } } };
  // Второе поле без первого — тоже пароль
  for (const user of [typed, { ...typed, password: "" }]) {
    const first = await load();
    first.dropWizard("role");
    first.startWizard("role", role({ mode: "new", user }));
    expect(tab.get(KEY)).toContain("petrov");
    expect(tab.get(KEY)).not.toContain("Qw7zz9");
    expect((await load()).begun("role")).toMatchObject(lost);
    first.closeWizard("role");
    expect(first.begun("role")).toMatchObject(lost);
  }
});

test("новая роль без пароля остаётся на своём шаге; поля пароля после перезагрузки — пустые строки", async () => {
  (await load()).startWizard("role", role({ mode: "none" }));
  const form = (await load()).begun("role");
  expect(form).toMatchObject({ step: 3, who: { user: { password: "", again: "" } } });
  expect(form?.who.lost).toBeUndefined();
});
