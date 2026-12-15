import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// docs/react-decisions.md, «Сверка 2026-12-12», С-4, хвост: «Создать правило записи» в таблице камер хранилища
const STORAGE = "50000001-0000-4000-8000-000000000000"; // «Хранилище — Офис»
const CAMERA = "30000038-0000-4000-8000-000000000000"; // «Парковка»: встроенные детекторы движения, правила записи нет
const NAME = "Парковка — запись по движению";

interface Demo {
  reference: { capabilities: { features: string[] } };
  units: { uid: string; properties: Record<string, unknown> }[];
}
/** Набор demo: «Парковка» уже пишет по движению, у системы нет названных возможностей. */
function patchWithout(...drop: string[]) {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { reference, units } = JSON.parse(readFileSync(file, "utf8")) as Demo;
  return {
    reference: { capabilities: { features: reference.capabilities.features.filter((f) => !drop.includes(f)) } },
    units: units.map((u) => (u.uid === CAMERA ? { ...u, properties: { ...u.properties, recordMode: "motion" } } : u)),
  };
}

async function open(page: Page, url: string, ui: "old" | "new", fixturePatch: object) {
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch }),
  });
  expect(res.ok).toBe(true);
  await page.goto(`${url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#node=${STORAGE}`);
}

/** Строка «Парковки» в таблице камер хранилища. */
async function parking(page: Page) {
  await page.getByRole("textbox", { name: "Имя, IP, MAC, производитель, модель…" }).fill("Парковка");
  const row = page.locator("main").getByRole("row").filter({ hasText: "Парковка" }).first();
  await expect(row.getByText(NO_RULE)).toBeVisible();
  return row;
}
const APPLY = /^Применить \(\d+\)$/;
const NO_RULE = "Запись не начнётся, потому что ни одно правило автоматизации не запускает запись по движению.";
/** Правила камеры на сервере. */
const rulesOf = async (url: string) =>
  ((await (await fetch(`${url}/rules`)).json()) as { items: { id: string; name: string }[] }).items.filter(
    (r) => r.name === NAME,
  );

test("без autoRules и ruleSteps: «Создать правило записи» — строка плана хранилища, правило заводит консоль после «Применить»", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui, patchWithout("autoRules", "ruleSteps"));
  const row = await parking(page);
  await row.getByRole("button", { name: "Создать правило записи" }).click();
  await expect(row.getByText(`После «Применить» консоль создаст правило «${NAME}».`)).toBeVisible();
  expect(await rulesOf(stand.url)).toEqual([]);
  await page
    .locator("#cardFoot")
    .getByRole("button", { name: /^Показать план/ })
    .click();
  // План старой — не окно: ищем по всей странице
  await expect(page.getByRole("cell", { name: `«Парковка»: Добавить: правило «${NAME}»`, exact: true })).toBeVisible();
  await page.getByRole("button", { name: APPLY }).click();
  await expect(page.getByText(`Консоль создала правило: «${NAME}»`)).toBeVisible();
  await expect.poll(async () => (await rulesOf(stand.url)).length).toBe(1);
});

test("«Сбросить» хранилища снимает строку правила", async ({ page, stand, ui }) => {
  await open(page, stand.url, ui, patchWithout("autoRules", "ruleSteps"));
  const row = await parking(page);
  await row.getByRole("button", { name: "Создать правило записи" }).click();
  await page.locator("#cardFoot").getByRole("button", { name: "Сбросить", exact: true }).click();
  await expect(row.getByRole("button", { name: "Создать правило записи" })).toBeVisible();
});

test("с autoRules: строка плана — правка камеры, правило заводит сервер", async ({ page, stand, ui }) => {
  await open(page, stand.url, ui, patchWithout());
  const row = await parking(page);
  await row.getByRole("button", { name: "Создать правило записи" }).click();
  await expect(row.getByText(`После «Применить» сервер создаст правило «${NAME}».`)).toBeVisible();
  await page
    .locator("#cardFoot")
    .getByRole("button", { name: /^Показать план/ })
    .click();
  await expect(page.getByRole("cell", { name: `«Парковка»: Добавить: правило «${NAME}»`, exact: true })).toBeVisible();
  await page.getByRole("button", { name: APPLY }).click();
  await expect.poll(async () => (await rulesOf(stand.url)).length).toBe(1);
});
