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
async function mark(page: Page, n: number, all = 50) {
  const marked = page.locator(".ck-fc dd").last();
  await page.locator(".ck-hits").focus();
  for (let i = 1; i <= n; i++) {
    await page.keyboard.press(i % 5 ? "1" : "2");
    await expect(marked).toHaveText(`${String(i)} из ${String(all)}`);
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
  await expect(row(page).getByRole("button", { name: "Прежний итог:" })).toBeVisible();
  await expect(row(page).getByRole("button", { name: "Проверить снова" })).toBeVisible();
});
async function mark10(page: Page) {
  await page.keyboard.press("2");
  await expect(page.locator(".ck-fc dd").last()).toHaveText("10 из 50");
}

/** Камера без архива: правим ответ сервера. */
const noArchive = (page: Page) =>
  page.route(`**/units/${CAMERA}`, async (route) => {
    const res = await route.fetch();
    const unit = (await res.json()) as { properties: Record<string, unknown> };
    const properties = Object.fromEntries(
      Object.entries(unit.properties).filter(([name]) => name !== "archiveId" && name !== "extraArchives"),
    );
    await route.fulfill({ response: res, json: { ...unit, properties } });
  });
/** Своя запись: сколько часов назад начало, конец — сейчас. */
async function runOwn(page: Page, hours: number) {
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await page.getByRole("combobox", { name: "Период записи" }).selectOption({ label: "Свой период" });
  const start = page.getByLabel("Начало", { exact: true });
  const end = await page.getByLabel("Конец", { exact: true }).inputValue();
  await start.fill(new Date(Date.parse(`${end.slice(0, 16)}Z`) - hours * 3_600_000).toISOString().slice(0, 16));
  await button(page, "Начать проверку").click();
}

test("ход виден; проверку остановили — экран это говорит", async ({ page, openApp, stand }) => {
  await openApp(`#node=${TRACKER}`);
  await run(page);
  await expect(page.getByRole("progressbar", { name: "Сервер проверяет запись" })).toBeVisible();
  await expect(page.getByText(/Просмотрено .+ из 24 ч/)).toBeVisible();
  await button(page, "Остановить").click();
  await expect(page.getByText(/Проверку остановили раньше срока/)).toBeVisible();
  const [pass] = await passes(stand.url, `detectorUid=${TRACKER}&source=scan`);
  expect(pass?.state).toBe("cancelled");
});

// Учебный сервер до конца прогона сработок не отдаёт: остановленный на полпути прогон собираем из ответа
for (const [hours, rough] of [
  [20, true],
  [30, false],
] as const) {
  test(`остановлен после ${String(hours)} ч: найденное осталось, ${rough ? "прогноз грубый" : "прогнозу хватает"}`, async ({
    page,
    openApp,
  }) => {
    await page.route(/\/archive-passes\?.*detectorUid/, async (route) => {
      const res = await route.fetch();
      const list = (await res.json()) as { items: Pass[] };
      const items = list.items.map((p) =>
        p.state === "done" ? { ...p, state: "cancelled", coveredSec: hours * 3600 } : p,
      );
      await route.fulfill({ response: res, json: { ...list, items } });
    });
    await openApp(`#node=${TRACKER}`);
    await run(page);
    const note = page.getByText(/Проверку остановили раньше срока/);
    await expect(note).toBeVisible();
    await expect(note).toContainText(rough ? "Прогноз на сутки грубый" : "Для прогноза этого хватает");
    await mark(page, 10);
    await button(page, "К настройкам").click();
    await expect(row(page)).toContainText(/В сутки: ложных ≈ \d+/);
    await expect(row(page).getByText("Прогноз грубый")).toHaveCount(rough ? 1 : 0);
  });
}

test("записи меньше 6 часов: прогноз назван грубым и в проверке, и под кадром", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await runOwn(page, 3);
  await expect(page.getByText(/Просмотрено меньше 6 часов записи: 3 ч\. Прогноз на сутки грубый/)).toBeVisible();
  await mark(page, 10, 18);
  await button(page, "К настройкам").click();
  await expect(row(page)).toContainText("Прогноз грубый: просмотрено 3 ч.");
});

test("предел 500 сработок: после «Досмотреть остальное» в счёте только отметки новой выборки", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${TRACKER}`);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await page.getByRole("combobox", { name: "Период записи" }).selectOption({ label: "Последние 7 суток" });
  await button(page, "Начать проверку").click();
  const limit = page.getByText(/Сервер нашёл 500 сработок и остановился/);
  await expect(limit).toContainText("Для прогноза этого хватает");
  await mark(page, 20);
  await button(page, "Досмотреть остальное").click();
  await expect(limit).toHaveCount(0);
  await expect(page.locator(".ck-hits")).toBeVisible();
  const left = Number.parseInt(await page.locator(".ck-fc dd").last().innerText());
  expect(left).toBeLessThan(20);
  const counted = (await page.locator(".ck-fc details").textContent()) ?? "";
  const [yes = 0, no = 0] = /да — (\d+), нет — (\d+)/.exec(counted)?.slice(1).map(Number) ?? [];
  expect(yes + no).toBe(left);
});

test("значение по умолчанию выбрали заново — итог не прежний", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await run(page);
  await mark(page, 10);
  await button(page, "К настройкам").click();
  await expect(row(page)).toContainText("В сутки: ложных");
  await netFor(page).selectOption({ label: "Человек сверху" });
  await expect(row(page)).toContainText("Прежний итог");
  await netFor(page).selectOption({ label: "Человек" });
  await expect(row(page)).toContainText("В сутки: ложных");
  await expect(row(page)).not.toContainText("Прежний итог");
});

test("проверить нельзя: встроенный детектор — без кнопки, нет архива — кнопка неактивна", async ({ page, openApp }) => {
  await openApp(`#node=${BUILTIN}`);
  await expect(row(page)).toContainText("Этот детектор работает в камере");
  await expect(row(page).getByRole("button")).toHaveCount(0);

  await noArchive(page);
  await openApp(`?no-archive#node=${TRACKER}`);
  await expect(row(page)).toContainText("У камеры нет архива");
  await expect(row(page).getByRole("button", { name: "Проверить на архиве" })).toBeDisabled();
});

test("архива больше нет, а проверка есть: итог открывается, новую не начать", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await run(page);
  await mark(page, 10);
  await noArchive(page);
  await page.reload();
  await expect(row(page)).toContainText("У камеры нет архива");
  await expect(row(page)).toContainText("В сутки: ложных");
  await button(page, "Открыть проверку").click();
  await expect(page.locator(".ck-fc dd").last()).toHaveText("10 из 50");
  await expect(button(page, "Новая проверка")).toBeDisabled();
});

for (const missing of ["createArchiveScan", "putArchivePassVerdict"])
  test(`система без ${missing}: строки проверки нет, сработки камеры на месте`, async ({ page, openApp }) => {
    await page.route("**/reference*", async (route) => {
      const res = await route.fetch();
      const all = (await res.json()) as { capabilities: { operations: string[] } };
      const operations = all.capabilities.operations.filter((o) => o !== missing);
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
  // Камеру набора выключило правило: ноль сработок с причиной
  await expect(live(page)).toContainText("Камера выключена. Новых сработок не будет");
  await expect(live(page)).toContainText(/Применили в \d\d:\d\d/);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await expect(live(page)).toBeHidden();
  await button(page, "К настройкам").click();
  await expect(live(page)).toContainText("Прежние настройки");
});

test("сработки сразу после «Применить» — уже с новыми настройками, хотя журнал точен до секунды", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${TRACKER}`);
  await expect(live(page)).toContainText("Текущие настройки");
  await netFor(page).selectOption({ label: "Человек сверху" });
  await button(page, /^Показать план/).click();
  // Начало секунды: и «Применить», и сработка успеют в ту же секунду
  await page.waitForTimeout(1200 - (Date.now() % 1000));
  const saved = page.waitForResponse((r) => r.request().method() !== "GET" && /\/(units|operations)/.test(r.url()));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await saved;
  const fired = await fetch(`${stand.url}/test/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "unit.event", deviceId: TRACKER, eventId: "det.triggered" }),
  });
  expect(fired.status).toBe(200);
  await expect(live(page).locator(".fr-n.new b")).toHaveText("1");
});
