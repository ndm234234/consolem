import { beforeEach, expect, test, vi } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import type { ObjectDraft } from "./wizard";

const tab = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  return kept;
});
const KEY = "cfg.wz.object";
/** Страницу загрузили заново: тот же человек, та же вкладка. */
const load = async () => {
  vi.resetModules();
  const { setUser } = await import("../../core/personal");
  const { leaveGuards } = await import("../../core/draft/leave");
  const wizard = await import("./wizard");
  setUser("u1");
  return { ...wizard, asks: () => [...leaveGuards].some((isDirty) => isDirty()) };
};
const server = { uid: "s1", domainId: "d1", parentId: null, properties: {} } as unknown as Unit;
const kept = () => JSON.parse(tab.get(KEY) ?? "null") as ObjectDraft;
beforeEach(() => {
  tab.clear();
});

test("пароль нового объекта в браузер не попадает; черновик помнит, что его вводили", async () => {
  const first = await load();
  first.openAddService(server, true);
  expect(first.asks()).toBe(false);
  // code — поле, которое секретным назвал только вид
  const values = { host: "h", password: "Qw7zz9", code: "Qw7zz9" };
  first.editObject({ kind: "recognizer.ext", step: "where", writeOnly: ["code"], values });
  expect(first.asks()).toBe(true);
  expect(tab.get(KEY)).not.toContain("Qw7zz9");
  expect(kept()).toMatchObject({ step: "where", values: { host: "h" }, lost: true });

  const again = await load();
  const draft = kept();
  expect(again.needsSecret(draft)).toBe(true);
  expect(again.needsSecret({ ...draft, values: { host: "h", password: "x" } })).toBe(false);
  again.editObject({ name: "Имя" });
  expect(kept()).toMatchObject({ name: "Имя", lost: true });
  again.dropObject();
  expect(tab.has(KEY)).toBe(false);
  expect(again.asks()).toBe(false);
});

test("пароля не вводили — просить нечего", async () => {
  const { editObject, openAddService } = await load();
  openAddService(server, true);
  editObject({ kind: "email", values: { host: "h", password: "" } });
  expect(kept().lost).toBe(false);
});
