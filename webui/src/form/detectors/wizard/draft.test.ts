import { beforeEach, expect, test, vi } from "vitest";
import type { OwnRule } from "./draft";
import { needsWeb } from "./ownRule";
import type { Choice } from "./plan";

const store = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  return kept;
});
const { dropPersonal, setUser } = await import("../../../core/personal");
const { closeWizard, dropWizard, editWizard, hasWork, openDetectorWizard, sameStart, wizard } = await import("./draft");

const fight = { key: "a:fight", values: { detectorKind: "other", analyticsKind: "fight" } } as unknown as Choice;
const from = { folder: "f1", choice: fight };
const draft = () => {
  const { draft: now } = wizard.getState();
  if (!now) throw new Error("черновика нет");
  return now;
};
const inBrowser = () => [...store.keys()].filter((key) => key.startsWith("cfg.detWizard"));
setUser("u1");
beforeEach(dropWizard);

test("вид и папку списка выбрала консоль: закрыли сразу — черновика нет", () => {
  openDetectorWizard(null, from);
  expect(draft()).toMatchObject({ choice: "a:fight", facets: { folder: "f1" }, cameras: [], rule: { mode: "alarm" } });
  expect(hasWork(draft())).toBe(false);
  closeWizard();
  expect(wizard.getState().draft).toBeNull();
  expect(inBrowser()).toEqual([]);
});

test("отметили камеру — черновик есть: то же начало продолжает его, другое — сначала вопрос", () => {
  openDetectorWizard(null, from);
  editWizard(() => ({ cameras: ["c1"] }));
  expect(hasWork(draft())).toBe(true);
  expect(inBrowser()).toEqual(["cfg.detWizard"]);
  closeWizard();
  openDetectorWizard(null, from);
  expect(wizard.getState()).toMatchObject({ open: true, asked: null });
  closeWizard();
  for (const start of [
    { ...from, folder: "" },
    { ...from, choice: null },
  ]) {
    expect(sameStart(draft(), start)).toBe(false);
    openDetectorWizard(null, start);
    expect(wizard.getState()).toMatchObject({ open: false, asked: { start } });
    expect(draft().cameras).toEqual(["c1"]);
  }
  // Мастер открыли не из списка: начала нет, черновик просто продолжают
  openDetectorWizard(null);
  expect(wizard.getState().open).toBe(true);
});

test("вошёл другой или человек вышел — черновика нет; запись другого вида — мастер пуст", () => {
  openDetectorWizard(null, from);
  editWizard(() => ({ cameras: ["c1"] }));
  setUser("u2");
  expect(wizard.getState()).toEqual({ draft: null, open: false, asked: null });
  setUser("u1");
  expect(wizard.getState().draft).toBeNull();
  openDetectorWizard(null, from);
  editWizard(() => ({ cameras: ["c1"] }));
  dropPersonal();
  expect(wizard.getState().draft).toBeNull();
  expect(inBrowser()).toEqual([]);
  store.set("consolem.personal", "u1 ");
  store.set("cfg.detWizard", '{"cameras":1}');
  setUser("u1");
  expect(wizard.getState().draft).toBeNull();
});

test("веб-запрос правила: адреса, заголовков и тела в браузере нет; после перезагрузки мастер ждёт их на шаге «Правило»", () => {
  const web = { source: "net", action: "http", method: "POST", url: "https://h/botQw7zz9", headers: "X: Qw7zz9" };
  const steps = [
    { ...web, body: "Qw7zz9" },
    { source: "journal", action: "write", text: "запись" },
    { control: "check", yes: [web], no: [] },
  ];
  openDetectorWizard(null, from);
  const own = { conditions: [], steps, logOnly: false } as unknown as OwnRule;
  editWizard(({ rule }) => ({ cameras: ["c1"], step: "end", rule: { ...rule, mode: "custom", own } }));
  expect(store.get("cfg.detWizard")).not.toContain("Qw7zz9");
  expect(draft().rule).toMatchObject({ own });
  expect(draft().rule.lost).toBeUndefined();

  const kept = store.get("cfg.detWizard") ?? "";
  dropPersonal();
  store.set("consolem.personal", "u1 ");
  store.set("cfg.detWizard", kept);
  setUser("u1");
  const bare = { source: "net", action: "http", method: "POST" };
  expect(draft()).toMatchObject({ step: "rule", rule: { lost: true, mode: "custom" } });
  expect(needsWeb(draft().rule)).toBe(true);
  expect(draft().rule.own?.steps).toEqual([bare, steps[1], { control: "check", yes: [bare], no: [] }]);
  // Адрес нужен каждому веб-запросу, и вложенному тоже; решает правило, а не открытый шаг
  const waits = (first: string, inner: string) => {
    const check = { control: "check", yes: [{ ...bare, url: inner }], no: [] };
    const filled = { ...own, steps: [{ ...bare, url: first }, check] } as unknown as OwnRule;
    return needsWeb({ ...draft().rule, own: filled });
  };
  expect(waits("https://example.org/a", "")).toBe(true);
  expect(waits("https://example.org/a", "https://example.org/b")).toBe(false);
  expect(needsWeb({ ...draft().rule, mode: "record" })).toBe(false);
});
