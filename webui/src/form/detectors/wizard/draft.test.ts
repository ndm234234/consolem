import { beforeEach, expect, test, vi } from "vitest";
import type { Choice } from "./plan";

const store = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  return kept;
});
const { closeWizard, dropWizard, editWizard, hasWork, openDetectorWizard, sameStart, wizard } = await import("./draft");

const fight = { key: "a:fight", values: { detectorKind: "other", analyticsKind: "fight" } } as unknown as Choice;
const from = { folder: "f1", choice: fight };
const draft = () => {
  const { draft: now } = wizard.getState();
  if (!now) throw new Error("черновика нет");
  return now;
};
beforeEach(dropWizard);

test("вид и папку списка выбрала консоль: закрыли сразу — черновика нет", () => {
  openDetectorWizard(null, from);
  expect(draft()).toMatchObject({ choice: "a:fight", facets: { folder: "f1" }, cameras: [], rule: { mode: "alarm" } });
  expect(hasWork(draft())).toBe(false);
  closeWizard();
  expect(wizard.getState().draft).toBeNull();
  expect(store.size).toBe(0);
});

test("отметили камеру — черновик есть: то же начало продолжает его, другое — сначала вопрос", () => {
  openDetectorWizard(null, from);
  editWizard(() => ({ cameras: ["c1"] }));
  expect(hasWork(draft())).toBe(true);
  expect(store.size).toBe(1);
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
