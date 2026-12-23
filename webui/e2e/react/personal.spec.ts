import type { Page } from "@playwright/test";
import { clickAssistant, expect, test } from "../stand.ts";

// Общий компьютер: незаконченные мастера и разговоры с Ассистентом видит только тот, кто их начал (И-75)
test.use({ ui: "new", viewport: { width: 1800, height: 900 } });

const DOMAIN = "10000001-0000-4000-8000-000000000000";
const rail = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Разделы", exact: true }).getByText(name).click();
const docks = (page: Page) =>
  page.getByRole("status").filter({ has: page.getByRole("button", { name: "Продолжить" }) });
const assistant = (page: Page) => page.getByRole("complementary", { name: "Ассистент" });
const history = async (page: Page) => {
  await clickAssistant(page);
  await assistant(page).getByRole("button", { name: "История разговоров", exact: true }).click();
};
const TALK = "покажи камеры без детектора движения";

/** Выйти и войти другим: оба — администраторы, им видно одно и то же. */
async function change(page: Page, from: string, to: string) {
  await page.getByRole("button", { name: new RegExp(from) }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("form", { name: "Конфигуратор" })).toBeVisible();
  const address = page.getByLabel("Адрес сервера домена");
  if (await address.isVisible()) await address.fill("10.0.11.30");
  await page.getByLabel("Логин", { exact: true }).fill(to);
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(to) })).toBeVisible();
}

test("вошёл другой человек — чужих мастеров и разговоров нет; вошёл прежний — они на месте", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  const box = page.getByRole("dialog");
  // Мастер серверов
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Серверы…" }).click();
  await box.getByLabel("Адреса серверов").fill("10.30.0.13");
  await box.getByRole("button", { name: /^Закрыть/ }).click();
  // Мастер правила
  await rail(page, "Автоматизация");
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await box.getByText("По расписанию", { exact: true }).first().click();
  await box.getByRole("button", { name: "Далее" }).click();
  await box.getByRole("button", { name: /^Закрыть/ }).click();
  await expect(docks(page)).toHaveCount(2);
  // Разговор
  await clickAssistant(page);
  const field = assistant(page).getByRole("textbox").first();
  await field.fill(TALK);
  await field.press("Enter");
  await expect(page.getByText(/^Ассистент: \d+/)).toBeVisible();
  await field.press("Escape");

  await change(page, "root", "admin");
  await rail(page, "Автоматизация");
  await expect(page.getByRole("button", { name: "Правило", exact: true })).toBeVisible();
  await expect(docks(page)).toHaveCount(0);
  await history(page);
  // История открыта: в ней только пустой разговор, который начала сама панель
  await expect(assistant(page).getByRole("button", { name: /^Новый разговор \d/ })).toBeVisible();
  await expect(assistant(page).getByText(TALK)).toHaveCount(0);
  // Строки мастеров грузятся отдельно: к этому времени чужая уже была бы видна
  await expect(docks(page)).toHaveCount(0);

  await change(page, "admin", "root");
  await expect(docks(page)).toHaveCount(2);
  await history(page);
  await expect(assistant(page).getByText(TALK).first()).toBeVisible();
  await docks(page).filter({ hasText: "Добавление серверов" }).getByRole("button", { name: "Продолжить" }).click();
  await expect(box.getByLabel("Адреса серверов")).toHaveValue("10.30.0.13");
});
