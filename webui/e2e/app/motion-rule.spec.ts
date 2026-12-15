import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// docs/react-decisions.md, «Сверка 2026-12-12», С-4: правило записи по движению у системы без autoRules
const CAMERA = "30000038-0000-4000-8000-000000000000"; // «Парковка»: встроенные детекторы движения, правила записи нет

interface Demo {
  reference: { capabilities: { features: string[] } };
  units: { uid: string; properties: Record<string, unknown>; status?: Record<string, unknown> }[];
}
const demo = () =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json"), "utf8")) as Demo;
/** Набор demo: камера уже пишет по движению, у системы нет названных возможностей. */
function patchWithout(...drop: string[]) {
  const { reference, units } = demo();
  return {
    reference: { capabilities: { features: reference.capabilities.features.filter((f) => !drop.includes(f)) } },
    units: units.map((u) => (u.uid === CAMERA ? { ...u, properties: { ...u.properties, recordMode: "motion" } } : u)),
  };
}
/** Набор demo без названных возможностей; камера пишет, как в наборе. */
const featuresWithout = (...drop: string[]) => {
  const { reference } = demo();
  return {
    reference: { capabilities: { features: reference.capabilities.features.filter((f) => !drop.includes(f)) } },
  };
};

async function open(page: Page, url: string, ui: "old" | "new", fixturePatch: object, gap = NO_RULE) {
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch }),
  });
  expect(res.ok).toBe(true);
  await page.goto(`${url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#node=${CAMERA}`);
  await page.locator("main").getByRole("button", { name: "Архив", exact: true }).click();
  if (gap) await expect(page.getByText(gap)).toBeVisible();
  // У новой поля открыты сразу
  if (ui === "old") await page.locator("main").getByRole("button", { name: "Изменить" }).first().click();
}
const NO_RULE = "Запись не начнётся, потому что ни одно правило автоматизации не запускает запись по движению.";
const NAME = "Парковка — запись по движению";
/** Правила камеры на сервере. */
const rulesOf = async (url: string) =>
  ((await (await fetch(`${url}/rules`)).json()) as { items: { id: string; name: string }[] }).items.filter(
    (r) => r.name === NAME,
  );
/** Запросы страницы: тела POST /rules и POST /operations, PATCH объектов. */
function watch(page: Page) {
  const seen = { rules: [] as string[], operations: [] as string[], patches: [] as string[] };
  page.on("request", (r) => {
    const at = new URL(r.url()).pathname;
    if (r.method() === "POST" && at === "/rules") seen.rules.push(r.postData() ?? "");
    if (r.method() === "POST" && at === "/operations") seen.operations.push(r.postData() ?? "");
    if (r.method() === "PATCH" && at.startsWith("/units/")) seen.patches.push(at);
  });
  return seen;
}
/** «Создать правило записи» — строка черновика: до «Применить» на сервере ничего. */
async function draftRule(page: Page, url: string, seen: ReturnType<typeof watch>, will: string, result: string) {
  await page.getByRole("button", { name: "Создать правило записи" }).click();
  await expect(page.getByText(`${will} правило записи «${NAME}», когда вы примените изменения.`)).toBeVisible();
  expect(seen).toEqual({ rules: [], operations: [], patches: [] });
  expect(await rulesOf(url)).toEqual([]);
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByText(`Добавить: правило «${NAME}»`).last()).toBeVisible();
  await expect(page.getByText(result).first()).toBeVisible();
  await page.getByRole("button", { name: /^Применить \(/ }).click();
}

test("С-4. Без autoRules и ruleSteps: правило после операции создаёт консоль, тост с «Открыть»", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui, patchWithout("autoRules", "ruleSteps"));
  const seen = watch(page);
  await draftRule(page, stand.url, seen, "Консоль создаст", "консоль создаст после операции");
  await expect(page.getByText(`Консоль создала правило: «${NAME}»`)).toBeVisible();
  expect(seen.rules).toHaveLength(1);
  expect(JSON.parse(seen.rules[0] ?? "{}")).toMatchObject({
    name: NAME,
    enabled: true,
    start: "event",
    triggers: [{ event: "motion", target: { include: [{ uid: CAMERA }] } }],
    steps: [{ action: "record", target: { fromEvent: true }, params: { duration: "event", afterSec: 10 } }],
  });
  expect(await rulesOf(stand.url)).toHaveLength(1);
  await page.getByRole("button", { name: "Открыть", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(NAME) })).toBeVisible();
});

test("С-4. Без autoRules, с ruleSteps: правило — шаг createRule той же операции", async ({ page, stand, ui }) => {
  await open(page, stand.url, ui, patchWithout("autoRules"));
  const seen = watch(page);
  await draftRule(page, stand.url, seen, "Консоль создаст", "консоль создаст правило");
  await expect.poll(async () => (await rulesOf(stand.url)).length, { timeout: 15_000 }).toBe(1);
  expect(seen.rules).toEqual([]);
  expect(seen.operations).toHaveLength(1);
  const { items } = JSON.parse(seen.operations[0] ?? "{}") as {
    items: { uid: string; createRule?: { name: string } }[];
  };
  expect(items).toContainEqual(
    expect.objectContaining({ uid: CAMERA, createRule: expect.objectContaining({ name: NAME }) }),
  );
});

test("С-4. С autoRules: «Создать правило записи» — черновик, правило заводит сервер после операции", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui, patchWithout());
  const seen = watch(page);
  await draftRule(page, stand.url, seen, "Сервер создаст", "сервер создаст правило");
  await expect.poll(async () => (await rulesOf(stand.url)).length, { timeout: 15_000 }).toBe(1);
  expect(seen.rules).toEqual([]);
  expect(seen.operations).toHaveLength(1);
});

test("С-4. Без autoRules: режим «По движению» сам кладёт строку правила в план", async ({ page, stand, ui }) => {
  await open(page, stand.url, ui, featuresWithout("autoRules", "ruleSteps"), "");
  const seen = watch(page);
  await page
    .locator("main select")
    .filter({ has: page.locator("option", { hasText: "По движению" }) })
    .first()
    .selectOption({ label: "По движению" });
  await expect(page.getByText(`Консоль создаст правило записи «${NAME}», когда вы примените изменения.`)).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByText(`Добавить: правило «${NAME}»`).last()).toBeVisible();
  await page.getByRole("button", { name: /^Применить \(/ }).click();
  await expect(page.getByText(`Консоль создала правило: «${NAME}»`)).toBeVisible({ timeout: 15_000 });
  expect(seen.rules).toHaveLength(1);
  expect(await rulesOf(stand.url)).toHaveLength(1);
});

const SERVER = "20000001-0000-4000-8000-000000000000"; // сервер «Парковки»
/** Набор demo без autoRules, сервер «Парковки» без связи: правка камеры не применится. */
function serverOffWithout(...drop: string[]) {
  const { reference, units } = demo();
  return {
    reference: { capabilities: { features: reference.capabilities.features.filter((f) => !drop.includes(f)) } },
    units: units.map((u) => (u.uid === SERVER ? { ...u, status: { ...u.status, link: "offline" } } : u)),
  };
}

test("С-4. С ruleSteps: шаг createRule прошёл, правка режима камеры — нет: консоль удаляет правило", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui, serverOffWithout("autoRules"), "");
  await page
    .locator("main select")
    .filter({ has: page.locator("option", { hasText: "По движению" }) })
    .first()
    .selectOption({ label: "По движению" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByText(`Добавить: правило «${NAME}»`).last()).toBeVisible();
  await page.getByRole("button", { name: /^Применить \(/ }).click();
  await expect(
    page.getByText("Изменение камеры не применилось: консоль удалила правило записи по движению"),
  ).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await rulesOf(stand.url)).length).toBe(0);
});
