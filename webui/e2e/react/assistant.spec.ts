import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new", viewport: { width: 1800, height: 900 } });

interface Unit {
  uid: string;
  name: string;
  properties: { recordMode?: string };
}
const items = async <T>(url: string) => ((await (await fetch(url)).json()) as { items: T[] }).items;

const dock = (page: Page) => page.getByRole("complementary", { name: "Ассистент" });
const button = (page: Page, name: string) => dock(page).getByRole("button", { name, exact: true });
const say = async (page: Page, text: string) => {
  const field = dock(page).getByRole("textbox").first();
  await field.fill(text);
  await field.press("Enter");
  await expect(dock(page).getByText(text, { exact: true }).last()).toBeVisible();
  await expect(button(page, "Отменить ход")).toHaveCount(0);
};
const PLAN = "выключи запись на камере Главный вход";
const RULE = "создай правило: если движение на камере Главный вход, спроси оператора ночью";

test("ответ, отбор в дереве, история и перезагрузка", async ({ page, openApp }) => {
  await openApp();
  await expect(page.getByRole("button", { name: "Ассистент" })).toBeVisible();
  await page.keyboard.press("Control+i");
  await button(page, "сколько камер без связи").click();
  await expect(dock(page).getByText("Ассистент · проверить по разделу")).toBeVisible();
  await button(page, "Новый разговор").click();
  await say(page, "покажи камеры без детектора движения");
  await expect(page.getByText(/^Ассистент: \d+/)).toBeVisible();
  await button(page, "Выбрать всё").click();
  await expect(page.getByText(/^Отмечено \d+ из/)).toBeVisible();
  await page.getByRole("button", { name: "Снять", exact: true }).first().click();

  await page.reload();
  await page.getByRole("button", { name: "Ассистент" }).click();
  await button(page, "История разговоров").click();
  await dock(page).getByText("сколько камер без связи").click();
  await expect(dock(page).getByText("Ассистент · проверить по разделу")).toBeVisible();
  await dock(page).getByRole("textbox").press("Escape");
  await expect(dock(page)).toHaveCount(0);
});

test("план настройки: черновик и применение", async ({ page, openApp, stand }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  await say(page, PLAN);
  await expect(dock(page).getByText(/Консоль отметила объекты плана в дереве/)).toBeVisible();
  await expect(page.getByText("по плану ассистента: Только по правилу ×5")).toBeVisible();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const plan = page.getByRole("dialog");
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(plan).toHaveCount(0);
  // Щелчок мимо спрятал панель
  await page.getByRole("button", { name: "Ассистент" }).click();
  await expect(dock(page).getByText(/^План применён через карточку/)).toBeVisible();
  const found = `${stand.url}/units?kind=camera&q=${encodeURIComponent("Главный вход")}`;
  const uid = (await items<Unit>(found)).find((c) => c.name === "Главный вход")?.uid ?? "";
  const mode = async () => ((await (await fetch(`${stand.url}/units/${uid}`)).json()) as Unit).properties.recordMode;
  await expect.poll(mode).toBe("none");
});

test("план настройки применили: разговор знает об этом", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  await say(page, "выключи запись на камере Переговорная");
  await button(page, "Показать план").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(dock(page).getByText("План применён. Итог есть в журнале операций")).toBeVisible();
  await expect(button(page, "Отправить")).toBeVisible();
});

test("план настройки: уточнение снимает его из черновика", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  await say(page, PLAN);
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  await say(page, "сколько камер без связи");
  await expect(dock(page).getByText("План снят")).toBeVisible();
  await expect(page.getByRole("button", { name: /Показать план/ })).toHaveCount(0);
});

test("панель поверх: план уводит её с дороги, шапка ждёт ответа", async ({ page, openApp }) => {
  await page.setViewportSize({ width: 1300, height: 800 });
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  const field = dock(page).getByRole("textbox").first();
  await field.fill(PLAN);
  await field.press("Enter");
  await expect(page.getByRole("button", { name: "Ждёт ответа" })).toBeVisible();
  await expect(dock(page)).toHaveCount(0);
});

test("план правил: правило заводят «Только журнал»", async ({ page, openApp, stand }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  await say(page, `${RULE} по новому расписанию`);
  await expect(dock(page).getByText(/^Новое расписание/)).toBeVisible();
  await button(page, "Отказаться").click();
  await expect(button(page, "Применить")).toHaveCount(0);
  await say(page, RULE);
  await button(page, "Применить").click();
  await expect(dock(page).getByText("заведено: «Только журнал»")).toBeVisible();
  const rules = await items<{ name: string; logOnly: boolean }>(`${stand.url}/rules`);
  expect(rules.find((r) => r.name === "Вопрос при движении: Главный вход")?.logOnly).toBe(true);
});

test("план выгрузки открывает заказ", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  const field = dock(page).getByRole("textbox").first();
  await field.fill("выгрузи видео с камеры Главный вход за 5 минут");
  await field.press("Enter");
  await expect(page.getByRole("heading", { name: "Новая выгрузка" })).toBeVisible();
  await expect(page.getByText(/^Камеры · \d/)).toBeVisible();
  await expect(page.getByText("ассистент", { exact: true })).toBeVisible();
  await expect(button(page, "Открыть выгрузку")).toBeVisible();
});

test("отказ модели; пароль не остаётся в браузере", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  await say(page, `${PLAN} сбой`);
  await expect(dock(page).locator(".asst-msg.err")).toBeVisible();
  await say(page, "смени пароль камеры Главный вход на qwerty123");
  const saved = await page.evaluate(() => localStorage.getItem("consolem.next.assist"));
  expect(saved).not.toBeNull();
  expect(saved).not.toContain("qwerty123");
});

test("файл уходит с просьбой", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  const input = dock(page).locator("input[type=file]");
  await input.setInputFiles({ name: "a.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("x") });
  await expect(page.getByText("a.exe: файлы этого типа система не принимает")).toBeVisible();
  await input.setInputFiles({ name: "план.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(button(page, "Убрать файл план.png")).toBeVisible();
  const turn = page.waitForRequest((r) => r.url().endsWith("/assist/turns"));
  await say(page, "сколько камер на плане");
  expect((await turn).postDataJSON()).toMatchObject({ fileIds: [expect.any(String)] });
  await expect(button(page, "Убрать файл план.png")).toHaveCount(0);
  await expect(dock(page).getByText("план.png")).toBeVisible();
});

test("поиск в шапке: Enter спрашивает ассистента", async ({ page, openApp }) => {
  await openApp();
  const field = page.getByRole("combobox", { name: "Поиск" });
  await field.fill("сколько камер без связи");
  await expect(page.getByRole("option", { name: /Спросить ассистента/ })).toBeVisible();
  await field.press("Enter");
  await expect(dock(page).getByText("Ассистент · проверить по разделу")).toBeVisible();
  await expect(field).toHaveValue("");
});
