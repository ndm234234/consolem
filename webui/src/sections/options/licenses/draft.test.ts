import { beforeEach, expect, test, vi } from "vitest";
import type { LicenseActivationFile, LicenseKey, Unit } from "../../../core/api/gen/contract.schemas";

const tab = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  return kept;
});
/** Страницу загрузили заново: тот же человек, та же вкладка. */
const load = async () => {
  vi.resetModules();
  const { setUser } = await import("../../../core/personal");
  const { leaveGuards } = await import("../../../core/draft/leave");
  const store = await import("./draft");
  const { EMPTY_SOURCE } = await import("./source");
  setUser("u1");
  const now = () => store.keyWizard.getState().draft;
  return { ...store, EMPTY_SOURCE, now, asks: () => [...leaveGuards].some((isDirty) => isDirty()) };
};
const domains = [{ uid: "d1" }, { uid: "d2" }] as unknown as Unit[];
beforeEach(() => {
  tab.clear();
});

test("серийного номера и адреса файла запроса в браузере нет, а начатый мастер на месте", async () => {
  const first = await load();
  first.beginWizard({}, domains, "serial");
  expect(first.asks()).toBe(false);
  const source = { ...first.EMPTY_SOURCE, way: "serial" as const, domain: "d1" };
  first.editWizard({ source: { ...source, serial: "FREE-Qw7zz9" } });
  expect(first.asks()).toBe(true);
  expect(tab.get("cfg.wz.license")).not.toContain("Qw7zz9");
  const again = await load();
  expect(again.now()).toMatchObject({ lost: "serial", source: { way: "serial", serial: "" } });
  expect(again.asks()).toBe(true);

  const request = { name: "r.bin", url: "/files/1?token=Qw7zz9" } as unknown as LicenseActivationFile;
  again.editWizard({ source: { ...source, way: "offline", request } });
  expect(tab.get("cfg.wz.license")).not.toContain("Qw7zz9");
  expect((await load()).now()).toMatchObject({ lost: "request", source: { way: "offline", request: null } });
});

test("домен выбрала консоль — спрашивать не о чем; человек выбрал другой — есть о чем", async () => {
  const { asks, beginWizard, editWizard, hasWork, now } = await load();
  beginWizard({ domain: "d1" }, domains, "file");
  const draft = now();
  expect(draft && hasWork(draft, [])).toBe(false);
  expect(asks()).toBe(false);
  editWizard({ chosen: ["d1", "d2"] });
  expect(asks()).toBe(true);
});

test("открыли мастер готового ключа и ничего не меняли — спрашивать не о чем", async () => {
  const { asks, beginWizard, editWizard } = await load();
  const key = { id: "k1", version: "1", domainIds: ["d1"], features: [] } as unknown as LicenseKey;
  beginWizard({ key }, domains, "file");
  expect(asks()).toBe(false);
  editWizard({ step: 2 });
  expect(asks()).toBe(false);
  editWizard({ chosen: ["d1", "d2"] });
  expect(asks()).toBe(true);
});
