import type { Page } from "@playwright/test";
import { lot } from "../../src/cards/vms.detector/check/pair.ts";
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

const both = (page: Page) => page.getByRole("checkbox", { name: "Проверить и нынешние настройки" });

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
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await both(page).uncheck();
  await button(page, "Начать проверку").click();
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
  const { version: before } = (await (await fetch(`${stand.url}/units/${TRACKER}`)).json()) as { version: string };
  // Середина секунды: «Применить» и сработка — в одной секунде, событие «камера приняла настройки» — уже в следующей
  await page.waitForTimeout(1500 - (Date.now() % 1000));
  // Консоль услышала это событие и перечитала детектор: версия та же, счёт прежний
  const accepted = page.waitForResponse(async (r) => {
    if (r.request().method() !== "GET" || !r.url().endsWith(`/units/${TRACKER}`)) return false;
    const { version, status } = (await r.json()) as { version: string; status?: { observedVersion?: string } };
    return version !== before && status?.observedVersion === version;
  });
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && /\/operations(\?|$)/.test(r.url()));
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
  await accepted;
  await expect(live(page).locator(".fr-n.new b")).toHaveText("1");
});

// Сравнение двух проверок. Встроенный сервер меняет сработки только от «Уверенности»: 60 — все, 75 — половина
const threshold = (page: Page, n: number) => page.locator(".dw-right input[type=range]").first().fill(String(n));
const scale = (page: Page) => page.getByRole("region", { name: "Сработки двух проверок по времени" });
const result = (page: Page) => page.getByRole("region", { name: "Было и станет" });
const ask = (page: Page) => page.getByRole("region", { name: "Эта сработка вам нужна?" });
interface Scan {
  from: string;
  to: string;
  settings: { confidence: number };
}
function scansOf(page: Page) {
  const sent: Scan[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/archive-scans$/.test(r.url())) sent.push(r.postDataJSON() as Scan);
  });
  return sent;
}
/** Ответить клавишами: «Лишняя» — столько-то раз, остальные — «Нужна». */
async function answer(page: Page, n: number, extra: number, all = 72) {
  for (let i = 1; i <= n; i++) {
    await page.keyboard.press(i <= extra ? "2" : "1");
    await expect(result(page)).toContainText(`Отмечено ${String(i)} из ${String(all)}.`);
  }
}

/** Сколько ещё спросить о пропавших после второй пробы: первые 10 по жребию без тех, что отметили на первой. */
async function leftToAsk(url: string, before: string) {
  const after = (await passes(url, `detectorUid=${TRACKER}&source=scan`)).find(
    (p) => p.detector.settings["confidence"] === 85,
  );
  const res = await fetch(`${url}/archive-passes/${after?.id ?? ""}/compare?with=${before}&kind=there&limit=200`);
  const { items } = (await res.json()) as { items: { at: string; withVerdict?: string }[] };
  expect(items).toHaveLength(108);
  return items
    .toSorted((a, b) => lot(a.at) - lot(b.at))
    .slice(0, 10)
    .filter((x) => !x.withVerdict).length;
}

test("сравнение с нынешними настройками: две проверки одной записи, отметки, итог; вторая проба помнит отметки", async ({
  page,
  openApp,
  stand,
}) => {
  const sent = scansOf(page);
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await expect(both(page)).toBeChecked();
  await button(page, "Начать проверку").click();
  await expect(page.getByRole("progressbar")).toHaveCount(2);
  await expect(scale(page)).toContainText("Сейчас144 сработки");
  await expect(scale(page)).toContainText("С новыми72 сработки");
  expect(sent.map((s) => s.settings.confidence)).toEqual([60, 75]);
  expect([sent[1]?.from, sent[1]?.to]).toEqual([sent[0]?.from, sent[0]?.to]);

  // Спрашивают о сработке, которой с новыми настройками нет
  await expect(ask(page)).toContainText(/Сейчас\s*сработка есть\s*С новыми\s*сработки нет/);
  await expect(result(page)).toContainText("Отметить ещё 10 сработок");
  await answer(page, 10, 7);
  await expect(result(page)).toContainText("Уйдут лишние, но пропадут и нужные");
  await expect(result(page)).toContainText(/из них лишних\s*≈ 50/);
  await expect(page.getByText("Не устраивает — «К настройкам»")).toBeVisible();

  // Отметки — у проверки, которая эти сработки нашла
  const list = await passes(stand.url, `detectorUid=${TRACKER}&source=scan`);
  const old = list.find((p) => p.detector.settings["confidence"] === 60);
  const [human] = await passes(stand.url, `basedOn=${old?.id ?? ""}&source=human`);
  expect(human?.counts).toMatchObject({ yes: 3, no: 7 });

  await button(page, "К настройкам").click();
  await expect(row(page)).toContainText("Уйдёт лишних: ≈ 50, нужных: ≈ 22.");

  // Время отметки и проверки сервер хранит до секунды: человек за секунду новую проверку не начнёт
  await page.waitForTimeout(1100);
  await threshold(page, 85);
  await expect(row(page)).toContainText("Прежний итог");
  await button(page, "Проверить снова").click();
  await expect(page.getByText("Нынешние настройки на этой записи уже проверены")).toBeVisible();
  await expect(both(page)).toHaveCount(0);
  await button(page, "Начать проверку").click();
  await expect(result(page)).toContainText("Отмечено 10 из 108.");
  await expect(result(page)).toContainText("Отметок из прошлых проверок: 10.");
  expect(sent.map((s) => s.settings.confidence)).toEqual([60, 75, 85]);
  expect(sent[2]?.from).toBe(sent[0]?.from);
  // Прежние отметки входят в итог, когда до них дошёл жребий, а жребий зависит от времени сработок: обычно спросить надо
  // ещё 1–6, изредка (1 раз из 50) — ни одной. Экран называет точное число: после них итог есть, и ни одним раньше
  const asked = await leftToAsk(stand.url, old?.id ?? "");
  expect(asked).toBeLessThan(10);
  if (asked) await expect(result(page)).toContainText(new RegExp(`Отметить ещё ${String(asked)} сработ`));
  for (let i = 1; i <= asked; i++) {
    await expect(result(page)).not.toContainText("≈");
    await page.keyboard.press("1");
    await expect(result(page)).toContainText(`Отмечено ${String(10 + i)} из 108.`);
  }
  await expect(result(page)).toContainText("Уйдут лишние, но пропадут и нужные");
});

test("отметки прежней пробы переносит сервер, хотя её самой в сравнении нет", async ({ page, openApp }) => {
  const made: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/archive-passes$/.test(r.url()))
      made.push(r.postDataJSON() as Record<string, unknown>);
  });
  await openApp(`#node=${TRACKER}`);
  for (const n of [85, 65]) {
    await threshold(page, n);
    await row(page)
      .getByRole("button", { name: /^Проверить/ })
      .click();
    await both(page).uncheck();
    await button(page, "Начать проверку").click();
    await expect(page.locator(n === 85 ? ".ck-hits" : ".ck-scale")).toBeVisible();
    if (n === 65) {
      // Отмечаем появившиеся: их нашла только новая проверка
      for (let i = 1; i <= 10; i++) {
        await page.keyboard.press("1");
        await expect(result(page)).toContainText(`Отмечено ${String(i)} из`);
      }
      await expect(result(page)).toContainText("Лучше: появятся нужные сработки");
    }
    await button(page, "К настройкам").click();
  }
  expect(made).toHaveLength(1);
  expect(made[0]).not.toHaveProperty("carryFrom");

  await threshold(page, 75);
  await button(page, "Проверить снова").click();
  await expect(both(page)).toBeChecked();
  await button(page, "Начать проверку").click();
  await expect(scale(page)).toContainText("Сейчас144 сработки");
  await expect(result(page)).toContainText(/Отметок из прошлых проверок: \d+/);
  expect(made.length).toBeGreaterThan(1);
  for (const body of made.slice(1)) expect(body).toHaveProperty("carryFrom");
});

test("проверка нынешних настроек не вышла: экран это говорит и другую не подставляет", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 85);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await both(page).uncheck();
  await button(page, "Начать проверку").click();
  await expect(page.locator(".ck-hits")).toBeVisible();
  await button(page, "К настройкам").click();
  await page.route(/\/archive-passes\?.*detectorUid/, async (route) => {
    const res = await route.fetch();
    const list = (await res.json()) as { items: Pass[] };
    const items = list.items.map((p) =>
      p.detector.settings["confidence"] === 60 ? { ...p, state: "failed", why: "Том недоступен" } : p,
    );
    await route.fulfill({ response: res, json: { ...list, items } });
  });
  await threshold(page, 75);
  await button(page, "Проверить снова").click();
  await button(page, "Начать проверку").click();
  // Вверху консоли может стоять и полоса о целостности системы
  await expect(page.getByRole("alert").filter({ hasText: "Сравнить не с чем" })).toContainText("Том недоступен");
  await expect(scale(page)).toHaveCount(0);
  await expect(page.locator(".ck-hits")).toBeVisible();
});

test("пару остановили сразу: сравнить нечего, и под кадром нет вывода «Разницы нет»", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await run(page);
  await button(page, "Остановить").click();
  await expect(page.getByText(/Проверку остановили раньше/)).toBeVisible();
  await button(page, "К настройкам").click();
  await expect(row(page).getByRole("button")).toBeVisible();
  await expect(row(page)).not.toContainText("Разницы нет");
});

test("сервер принял только первую проверку: повтор не запускает её второй раз", async ({ page, openApp }) => {
  const sent = scansOf(page);
  let refuse = true;
  await page.route(/\/archive-scans$/, async (route) => {
    const { settings } = route.request().postDataJSON() as Scan;
    if (!refuse || settings.confidence === 60) return route.continue();
    refuse = false;
    return route.fulfill({ status: 503, json: { code: "UNAVAILABLE", message: "Сервер занят" } });
  });
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await run(page);
  await expect(page.getByText(/Нынешние настройки на этой записи уже проверены|Сервер уже проверяет/)).toBeVisible();
  await button(page, "Начать проверку").click();
  await expect(scale(page)).toContainText("С новыми72 сработки");
  expect(sent.map((s) => s.settings.confidence)).toEqual([60, 75, 75]);
});

test("галочку сняли, а нынешние уже проверены: сравнение — с ними, как обещает текст", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await run(page);
  await expect(scale(page)).toBeVisible();
  await button(page, "К настройкам").click();
  await threshold(page, 85);
  await button(page, "Проверить снова").click();
  const period = page.getByRole("combobox", { name: "Период записи" });
  await period.selectOption({ label: "Последние 3 суток" });
  await both(page).uncheck();
  await period.selectOption({ label: "Как в прошлой проверке" });
  await button(page, "Начать проверку").click();
  await expect(scale(page)).toContainText("Сейчас144 сработки");
  await expect(scale(page)).toContainText("С новыми36 сработок");
});

test("галочка снята: сравнение с прошлой проверкой, новые сработки — на нижней дорожке", async ({ page, openApp }) => {
  const sent = scansOf(page);
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await both(page).uncheck();
  await button(page, "Начать проверку").click();
  await expect(page.locator(".ck-hits")).toBeVisible();
  await expect(scale(page)).toHaveCount(0);
  await button(page, "К настройкам").click();

  await threshold(page, 65);
  await button(page, "Проверить снова").click();
  await both(page).uncheck();
  await button(page, "Начать проверку").click();
  await expect(scale(page)).toContainText("Было72 сработки");
  expect(sent.map((s) => s.settings.confidence)).toEqual([75, 65]);
  await expect(ask(page)).toContainText(/Было\s*сработки нет\s*С новыми\s*сработка есть/);
  await expect(result(page)).toContainText(/Появ[ия]тся \d+ сработ/);

  await page.getByRole("combobox", { name: "Сравнить с" }).selectOption({ label: "Не сравнивать" });
  await expect(scale(page)).toHaveCount(0);
  await expect(page.getByText("Детектор сработал верно?")).toBeVisible();
});

test("сработки одни и те же: разницы нет, вопросов нет", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await netFor(page).selectOption({ label: "Человек сверху" });
  await run(page);
  await expect(result(page)).toContainText("Разницы нет: сработки одни и те же");
  await expect(ask(page)).toContainText("Отмечать не нужно");
  await expect(button(page, /^Нужна/)).toHaveCount(0);
});

test("больше тысячи сработок: сравнение читает все страницы", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  // Страница — сто строк: так она кончается и на суточной записи
  await page.route(/\/archive-passes\/[^/]+\/(compare|hits)\?/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("limit")) url.searchParams.set("limit", "100");
    return route.continue({ url: url.href });
  });
  await run(page);
  await expect(scale(page)).toContainText("Сейчас144 сработки");
  await expect(result(page)).toContainText("Пропадут 72 сработки");
});

test("система не умеет сравнивать: одна проверка и прежний экран", async ({ page, openApp }) => {
  await page.route("**/reference*", async (route) => {
    const res = await route.fetch();
    const all = (await res.json()) as { capabilities: { operations: string[] } };
    const operations = all.capabilities.operations.filter((o) => o !== "compareArchivePasses");
    await route.fulfill({ response: res, json: { ...all, capabilities: { ...all.capabilities, operations } } });
  });
  const sent = scansOf(page);
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await row(page).getByRole("button", { name: "Проверить на архиве" }).click();
  await expect(both(page)).toHaveCount(0);
  await button(page, "Начать проверку").click();
  await expect(page.getByText("Детектор сработал верно?")).toBeVisible();
  await expect(scale(page)).toHaveCount(0);
  expect(sent.map((s) => s.settings.confidence)).toEqual([75]);
});

test("вернулись к проверенным настройкам и применили их: под кадром их итог, а не последней пробы", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${TRACKER}`);
  await threshold(page, 75);
  await run(page);
  await expect(scale(page)).toBeVisible();
  await answer(page, 10, 7);
  await button(page, "К настройкам").click();
  await threshold(page, 85);
  await button(page, "Проверить снова").click();
  await button(page, "Начать проверку").click();
  await expect(scale(page)).toContainText("С новыми36 сработок");
  await button(page, "К настройкам").click();

  await threshold(page, 75);
  await expect(row(page)).toContainText("Уйдёт лишних: ≈ 50, нужных: ≈ 22.");
  await expect(row(page)).not.toContainText("Прежний итог");
  await button(page, /^Показать план/).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  await expect(row(page)).toContainText("Уйдёт лишних: ≈ 50, нужных: ≈ 22.");
  await expect(row(page)).not.toContainText("Прежний итог");
  await button(page, "Открыть проверку").click();
  await expect(scale(page)).toContainText("144 сработки");
  await expect(scale(page)).toContainText("Сейчас72 сработки");
  await expect(page.getByText("Детектор уже работает с этими настройками")).toBeVisible();
});
