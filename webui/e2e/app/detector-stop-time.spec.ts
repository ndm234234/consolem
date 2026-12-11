import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Время остановки и ожидания у детектора остановившегося объекта (прототип 156, профиль vms.detector/1 1.20):
// поля stopTimeSec (умолчание 5) и stopWaitSec (умолчание 3), 1–60 с — в мастере «Добавить детекторы» на шаге
// «Настройка» и в окне детектора, блок «Условия срабатывания»; правка окна — через план и «Применить»
const GATE = "30000121-0000-4000-8000-000000000000";
const STOP = "30000013-0083-4000-8000-000000000002";
const POSE = "30000013-0080-4000-8000-000000000002";

interface Unit {
  uid: string;
  properties: Record<string, unknown>;
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;

const box = (page: Page) => page.locator(".dc-box");
const step = (page: Page) => box(page).locator(".dc-st.on");
async function next(page: Page) {
  const was = (await step(page).textContent()) ?? "";
  await expect(async () => {
    if ((await step(page).textContent()) === was)
      await box(page).getByRole("button", { name: "Далее" }).click({ timeout: 1000 });
    await expect(step(page)).not.toHaveText(was, { timeout: 1000 });
  }).toPass();
}
/** Поле формы мастера по подписи. */
const field = (scope: Locator, label: string) =>
  scope
    .locator(".dc-form > div")
    .filter({ hasText: new RegExp(`^${label}`) })
    .locator("input");
/** Блок окна детектора по заголовку. */
const section = (page: Page, title: string) =>
  page.locator("main .dw-sec", { has: page.getByRole("heading", { name: title, exact: true }) });

test("мастер: время остановки на шаге «Настройка», в «Проверке» и на сервере", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GATE}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  const row = box(page).locator(".cp-det", { hasText: /^Детектор остановившегося объекта/ });
  await expect(row).toContainText(
    "Детектор сработает, когда объект стоит в зоне дольше заданного времени. Это время задают на шаге «Настройка».",
    { timeout: 15_000 },
  );
  await row.getByRole("radio").check();
  await next(page);
  const set = box(page).locator(".dc-set");
  await expect(set).not.toContainText("Сервер не назвал свойства этого вида");
  await expect(field(set, "Время остановки")).toHaveValue("5");
  await expect(field(set, "Время ожидания")).toHaveValue("3");
  await expect(field(set, "Время ожидания")).toHaveAttribute("min", "1");
  await expect(field(set, "Время ожидания")).toHaveAttribute("max", "60");
  await field(set, "Время остановки").fill("60");
  await expect(set.locator(".dc-set-ft")).toContainText("Изменено: 1");
  await next(page);
  await box(page)
    .getByRole("radio", { name: /^Ничего не делать/ })
    .check();
  await next(page);
  await expect(box(page).locator(".dc-plan").first()).toContainText("Время остановки: 60");
  await expect(box(page)).not.toContainText("Время ожидания:");
  await box(page)
    .getByRole("button", { name: /^Создать 1 детектор/ })
    .click();
  await expect(box(page)).toBeHidden();
  const made = async () =>
    (await read<{ items: Unit[] }>(`${stand.url}/units?parentId=${GATE}`)).items.find(
      (u) => u.properties["analyticsKind"] === "stoppedObject",
    );
  await expect.poll(async () => (await made())?.properties["stopTimeSec"], { timeout: 15_000 }).toBe(60);
  expect((await made())?.properties["stopWaitSec"]).toBeUndefined();
});

test("окно детектора: «Условия срабатывания», правка через план", async ({ page, openApp, stand }) => {
  await openApp(`#node=${STOP}`);
  const sec = section(page, "Условия срабатывания");
  await expect(sec).toBeVisible({ timeout: 15_000 });
  const input = (label: string) => sec.locator(".dw-f", { hasText: new RegExp(`^${label}`) }).getByRole("spinbutton");
  const wait = input("Время ожидания");
  await expect(input("Время остановки")).toHaveValue("5");
  await expect(sec).toContainText("Можно задать от 1 до 60 с.");
  await expect(wait).toHaveValue("3");
  await expect(wait).toHaveAttribute("min", "1");
  await expect(wait).toHaveAttribute("max", "60");
  await wait.fill("12");
  await expect(page.getByText(/^Не применено: 1 изменение — Время ожидания/)).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("row", { name: /Время ожидания/ })).toBeVisible();
  await page
    .getByRole("button", { name: /^Применить/ })
    .last()
    .click();
  const props = async () => (await read<Unit>(`${stand.url}/units/${STOP}`)).properties;
  await expect.poll(async () => (await props())["stopWaitSec"], { timeout: 15_000 }).toBe(12);
  expect((await props())["stopTimeSec"]).toBeUndefined();
});

test("окно детектора другого вида: полей времени остановки нет", async ({ page, openApp }) => {
  await openApp(`#node=${POSE}`);
  await expect(page.locator("main .dw-sec").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("main").getByText("Время остановки", { exact: true })).toHaveCount(0);
  await expect(page.locator("main").getByText("Время ожидания", { exact: true })).toHaveCount(0);
});

test("мастер: у другого вида полей времени остановки нет", async ({ page, openApp }) => {
  await openApp(`#node=${GATE}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  const row = box(page).locator(".cp-det", { hasText: /^Детектор поз/ });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole("radio").check();
  await next(page);
  const set = box(page).locator(".dc-set");
  await expect(set.getByText("Свойства: Детектор поз")).toBeVisible();
  await expect(set).not.toContainText("Время остановки");
  await expect(set).not.toContainText("Время ожидания");
});
