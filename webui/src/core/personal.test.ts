import { beforeEach, expect, test, vi } from "vitest";

const browser = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => browser.get(key) ?? null,
  setItem: (key: string, value: string) => browser.set(key, value),
  removeItem: (key: string) => browser.delete(key),
});
/** Консоль открыли заново: пользователь ещё неизвестен. */
const load = async () => {
  vi.resetModules();
  return import("./personal");
};
beforeEach(() => {
  browser.clear();
});

test("у каждого пользователя своя запись; пока он неизвестен, личного нет", async () => {
  const first = await load();
  first.writePersonal("cfg.wz.access", { role: 1 });
  expect(browser.size).toBe(0);
  first.setUser("a");
  first.writePersonal("cfg.wz.access", { role: 1 });

  const second = await load();
  expect(second.readPersonal("cfg.wz.access")).toBeNull();
  second.setUser("b");
  expect(second.readPersonal("cfg.wz.access")).toBeNull();
  second.writePersonal("cfg.wz.access", { role: 2 });
  second.writePersonal("cfg.wz.access", null);

  const again = await load();
  again.setUser("a");
  expect(again.readPersonal("cfg.wz.access")).toEqual({ role: 1 });
});

test("пользователь сменился без перезагрузки: хранилища перечитывают своё, повтор того же — нет", async () => {
  const { onUser, readPersonal, setUser, writePersonal } = await load();
  const seen: unknown[] = [];
  onUser(() => seen.push(readPersonal("cfg.detWizard")));
  setUser("a");
  writePersonal("cfg.detWizard", 1);
  setUser("a");
  setUser("b");
  setUser("a");
  expect(seen).toEqual([null, null, 1]);
});

test("записи прежней версии получает тот, кто вошёл первым, и только один раз", async () => {
  browser.set("cfg.wz.license", '"ключ"');
  browser.set("consolem.next.assist", "[1]");
  browser.set("kit-theme", "dark");
  const first = await load();
  first.setUser("a");
  expect(first.readPersonal("cfg.wz.license")).toBe("ключ");
  expect(browser.has("cfg.wz.license")).toBe(false);
  expect(browser.get("kit-theme")).toBe("dark");
  first.setUser("b");
  expect(first.readPersonal("consolem.next.assist")).toBeNull();

  // Запись без пользователя после этого — не наша: её не берёт никто
  browser.set("cfg.wz.license", '"чужой"');
  const later = await load();
  later.setUser("b");
  expect(later.readPersonal("cfg.wz.license")).toBeNull();
  expect(browser.get("cfg.wz.license")).toBe('"чужой"');
});
