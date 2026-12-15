import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 162: проверка детектора на архиве. Сборка прототипа — на месте общей:
// CONSOLEM_PROTO=162 vite build --mode e2e --outDir dist/e2e; файл на время прогона — в e2e/react/
test.use({ ui: "new" });
const TRACKER = "30000027-0002-4000-8000-000000000000";
const CAMERA = "30000041-0000-4000-8000-000000000000";
const BUILTIN = "30000017-0000-4000-8000-000000000000";

const row = (page: Page) => page.getByRole("region", { name: "Проверка на архиве" });
const live = (page: Page) => page.getByRole("region", { name: "Сработки на камере" });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const netFor = (page: Page) => page.locator(".dw-right select").filter({ hasText: "Человек сверху" }).first();

interface Pass {
  id: string;
  state: string;
  coveredSec: number;
  counts: Record<string, number>;
  detector: { settings: Record<string, unknown> };
}
const passes = async (url: string, query: string) =>
  ((await (await fetch(`${url}/archive-passes?${query}`)).json()) as { items: Pass[] }).items;

async function run(page: Page) {
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await button(page, "Начать проверку").click();
}
/** Отметить клавишами: каждая пятая сработка — ложная. */
async function mark(page: Page, n: number) {
  const marked = page.locator(".ck-fc dd").last();
  await page.locator(".ck-hits").focus();
  for (let i = 1; i <= n; i++) {
    await page.keyboard.press(i % 5 ? "1" : "2");
    await expect(marked).toHaveText(`${String(i)} из 50`);
  }
}

test("путь до прогноза: запрос с черновиком, отметки на сервере, итог под кадром, прежний итог", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${TRACKER}`);
  await netFor(page).selectOption({ label: "Человек сверху" });
  await expect(row(page)).toContainText("В проверку войдёт 1 неприменённое изменение");
  const sent = page.waitForRequest((r) => r.method() === "POST" && /\/archive-scans$/.test(r.url()));
  await run(page);
  const body = (await sent).postDataJSON() as Record<string, unknown>;
  expect(body).toMatchObject({
    deviceId: CAMERA,
    detectorUid: TRACKER,
    alarms: [],
    localOnly: true,
    recordRejected: true,
    maxEvents: 500,
    // Вложенная правка черновика тоже в снимке
    settings: { confidence: 60, neuralNet: { standard: "personTop" } },
  });
  // Камера работает с прежними настройками
  const unit = (await (await fetch(`${stand.url}/units/${TRACKER}`)).json()) as { properties: object };
  expect(unit.properties).not.toHaveProperty("neuralNet");

  await expect(page.locator(".ck-hits")).toBeVisible();
  await mark(page, 9);
  await expect(page.locator(".ck-fc")).toContainText("Отметить ещё 1 сработку");
  await mark10(page);
  await expect(page.locator(".ck-fc-v")).toHaveText(/^≈ \d+$/);
  await button(page, "К настройкам").click();
  await expect(row(page)).toContainText(/В сутки: ложных ≈ \d+, верных ≈ \d+/);
  const [pass] = await passes(stand.url, `detectorUid=${TRACKER}&source=scan`);
  const [human] = await passes(stand.url, `basedOn=${pass?.id ?? ""}&source=human`);
  expect(human?.counts).toMatchObject({ yes: 8, no: 2 });

  // Вернулись — отметки на месте
  await button(page, "Открыть проверку").click();
  await expect(page.locator(".ck-fc dd").last()).toHaveText("10 из 50");
  await button(page, "К настройкам").click();

  // Настройку сменили: итог остаётся, но назван прежним
  await netFor(page).selectOption({ label: "Человек" });
  await expect(row(page).getByRole("button", { name: "Прежний итог" })).toBeVisible();
  await expect(row(page).getByRole("button", { name: "Проверить снова" })).toBeVisible();
});
async function mark10(page: Page) {
  await page.keyboard.press("2");
  await expect(page.locator(".ck-fc dd").last()).toHaveText("10 из 50");
}

test("проверку остановили: прогон кончился, экран это говорит", async ({ page, openApp, stand }) => {
  await openApp(`#node=${TRACKER}`);
  await run(page);
  await button(page, "Остановить").click();
  await expect(page.getByText(/Проверку остановили раньше срока|Детектор не нашёл сработок/).first()).toBeVisible();
  const [pass] = await passes(stand.url, `detectorUid=${TRACKER}&source=scan`);
  expect(pass?.state).toBe("cancelled");
});

test("предел 500 сработок: сказано, сколько записи просмотрено, остальное можно досмотреть", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${TRACKER}`);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await page.getByRole("combobox", { name: "Период записи" }).selectOption({ label: "Последние 7 суток" });
  await button(page, "Начать проверку").click();
  await expect(page.getByText(/Сервер нашёл 500 сработок и остановился/)).toBeVisible();
  await button(page, "Досмотреть остальное").click();
  await expect(page.getByText(/Сервер нашёл 500 сработок и остановился/)).toHaveCount(0);
});

test("проверить нельзя: встроенный детектор — без кнопки, нет архива — кнопка неактивна", async ({ page, openApp }) => {
  await openApp(`#node=${BUILTIN}`);
  await expect(row(page)).toContainText("Этот детектор работает в камере");
  await expect(row(page).getByRole("button")).toHaveCount(0);

  await page.route(`**/units/${CAMERA}`, async (route) => {
    const res = await route.fetch();
    const unit = (await res.json()) as { properties: Record<string, unknown> };
    const { archiveId: _a, extraArchives: _b, ...properties } = unit.properties;
    await route.fulfill({ response: res, json: { ...unit, properties } });
  });
  await openApp(`?no-archive#node=${TRACKER}`);
  await expect(row(page)).toContainText("У камеры нет архива");
  await expect(row(page).getByRole("button", { name: "Проверить на архиве" })).toBeDisabled();
});

test("система без проверки на архиве: строки нет, сработки камеры на месте", async ({ page, openApp }) => {
  await page.route("**/reference*", async (route) => {
    const res = await route.fetch();
    const all = (await res.json()) as { capabilities: { operations: string[] } };
    const operations = all.capabilities.operations.filter((o) => o !== "createArchiveScan");
    await route.fulfill({ response: res, json: { ...all, capabilities: { ...all.capabilities, operations } } });
  });
  await openApp(`#node=${TRACKER}`);
  await expect(live(page)).toContainText("Текущие настройки");
  await expect(row(page)).toHaveCount(0);
});

test("сработки на камере: после «Применить» прежние и новые рядом, счёт не сбивает открытая проверка", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${TRACKER}`);
  await expect(live(page)).toContainText("Текущие настройки");
  await netFor(page).selectOption({ label: "Человек сверху" });
  await expect(live(page)).toContainText("Камера работает с прежними настройками");
  await button(page, /^Показать план/).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(live(page)).toContainText("Прежние настройки");
  await expect(live(page)).toContainText("Новые настройки");
  await expect(live(page)).toContainText(/Применили в \d\d:\d\d/);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await expect(live(page)).toBeHidden();
  await button(page, "К настройкам").click();
  await expect(live(page)).toContainText("Прежние настройки");
});
