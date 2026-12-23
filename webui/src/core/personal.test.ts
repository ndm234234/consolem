import { beforeEach, expect, test, vi } from "vitest";

const storage = () => {
  const map = new Map<string, string>();
  const api = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
    removeItem: (key: string) => map.delete(key),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
  return { map, api };
};
const browser = storage();
const tab = storage();
vi.stubGlobal("localStorage", browser.api);
vi.stubGlobal("sessionStorage", tab.api);
vi.stubGlobal("location", { search: "", href: "http://h/" });
/** Страницу загрузили заново: пользователь ещё неизвестен. */
const load = async () => {
  vi.resetModules();
  return import("./personal");
};
beforeEach(() => {
  browser.map.clear();
  tab.map.clear();
});

test("запись живёт во вкладке и переживает перезагрузку; пока пользователь неизвестен, личного нет", async () => {
  const first = await load();
  first.writePersonal("cfg.wz.access", { role: 1 });
  expect(tab.map.size).toBe(0);
  first.setUser("a");
  first.writePersonal("cfg.wz.access", { role: 1 });
  expect(browser.map.size).toBe(0);

  const again = await load();
  expect(again.readPersonal("cfg.wz.access")).toBeNull();
  again.setUser("a");
  expect(again.readPersonal("cfg.wz.access")).toEqual({ role: 1 });
});

test("в той же вкладке вошёл другой: записи прежнего удалены, вернуть их нельзя", async () => {
  const { onUser, readPersonal, setUser, writePersonal } = await load();
  const seen: unknown[] = [];
  onUser(() => seen.push(readPersonal("cfg.detWizard")));
  setUser("a");
  writePersonal("cfg.detWizard", 1);
  setUser("a");
  setUser("b");
  setUser("a");
  expect(seen).toEqual([null, null, null]);

  writePersonal("cfg.detWizard", 2);
  const later = await load();
  later.setUser("b");
  expect(later.readPersonal("cfg.detWizard")).toBeNull();
  expect([...tab.map.values()].join()).not.toContain("2");
});

test("человек вышел: записей нет, поздняя запись не появляется", async () => {
  const { dropPersonal, onUser, setUser, writePersonal } = await load();
  tab.map.set("consolem.p32.tourBack", "адрес");
  setUser("a");
  writePersonal("consolem.next.assist", [1]);
  writePersonal("cfg.wz.object", { kind: "email" });
  let told = 0;
  onUser(() => (told += 1));
  dropPersonal();
  writePersonal("consolem.next.assist", [1, 2]);
  expect(told).toBe(1);
  expect([...tab.map.keys()]).toEqual(["consolem.p32.tourBack"]);
});

test("поле с паролем или ключом не пишем; признак «вводили» — не пароль", async () => {
  const { setUser, writePersonal } = await load();
  setUser("a");
  const empty = { password: "" };
  const inner = { password: "Qw7zz9", accessKey: "Qw7zz9", encryptionKey: "Qw7zz9", headers: ["Qw7zz9"], host: "h" };
  writePersonal("cfg.wz.object", { values: inner, empty, secret: true, list: [{ apiToken: "Qw7zz9", id: 1 }] });
  expect(JSON.parse(tab.map.get("cfg.wz.object") ?? "")).toEqual({
    values: { host: "h" },
    empty,
    secret: true,
    list: [{ id: 1 }],
  });
});

test("записи прежних версий удаляем при запуске, настройки браузера — нет", async () => {
  for (const key of ["cfg.wz.license", "cfg.wz.object@a", "consolem.next.assist@b", "consolem.personal"])
    browser.map.set(key, '"Qw7zz9"');
  const keep = ["kit-theme", "consolem.next.assist.width", "consolem.next.assist.position", "cfg.asideW"];
  for (const key of keep) browser.map.set(key, "1");
  const { dropOld } = await load();
  dropOld();
  expect([...browser.map.keys()]).toEqual(keep);
});

test("вкладку восстановил браузер после «Выйти»: её записи убраны и до входа, и у того же человека", async () => {
  const first = await load();
  first.setUser("a");
  first.writePersonal("cfg.detWizard", 1);
  const closed = [...tab.map];
  const restored = async () => {
    tab.map.clear();
    for (const [key, value] of closed) tab.map.set(key, value);
    return load();
  };
  // Никто не выходил — запись на месте
  const same = await restored();
  same.dropLeft();
  same.setUser("a");
  expect(same.readPersonal("cfg.detWizard")).toBe(1);

  first.tellLeft();
  (await restored()).dropLeft();
  expect(tab.map.size).toBe(0);
  const later = await restored();
  later.setUser("a");
  expect(later.readPersonal("cfg.detWizard")).toBeNull();
});

test("показ «Обучения» записей человека не видит и не трогает", async () => {
  const person = await load();
  person.setUser("a");
  person.writePersonal("cfg.detWizard", 1);
  const before = [...tab.map];
  vi.doMock("./learn/mode", () => ({ learning: true }));
  const show = await load();
  vi.doUnmock("./learn/mode");
  show.setUser("student");
  expect(show.readPersonal("cfg.detWizard")).toBeNull();
  show.writePersonal("cfg.detWizard", 2);
  show.dropLeft();
  show.tellLeft();
  show.dropPersonal();
  expect([...tab.map]).toEqual(before);
  expect(browser.map.size).toBe(0);
});
