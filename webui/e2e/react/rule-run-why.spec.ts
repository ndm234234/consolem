import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Серая «Запустить сейчас»: что сделать, написано под ней, а не только в подсказке при наведении.
test.use({ ui: "new" });

const run = (page: Page) => page.getByRole("button", { name: "Запустить сейчас" });
const openRule = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("treeitem", { name }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
};
const state = (page: Page, name: string) => page.locator("#main").getByRole("radio", { name, exact: true });

test("выключено — включить, затем применить; после «Применить» текста нет и кнопка работает", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRule(page, "Свет на складе по датчику");
  await expect(run(page)).toBeDisabled();
  await expect(run(page)).toHaveAccessibleDescription("Чтобы запустить, выбрать состояние «Работает»");
  await expect(page.getByText("Чтобы запустить, выбрать состояние «Работает»")).toBeVisible();
  const tabs = page.locator("#main").getByRole("tablist").first();
  const before = await tabs.boundingBox();

  await state(page, "Работает").click();
  await expect(run(page)).toHaveAccessibleDescription("Чтобы запустить, применить изменения");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect(run(page)).toBeEnabled();
  await expect(page.getByText(/^Чтобы запустить/)).toHaveCount(0);
  // Текст появляется и уходит, а вкладки стоят на месте
  expect((await tabs.boundingBox())?.y).toBe(before?.y);
});

test("правило с ошибкой — исправить ошибки", async ({ page, openApp }) => {
  await openApp();
  await openRule(page, "Тревога на периметре");
  await expect(run(page)).toBeDisabled();
  await expect(run(page)).toHaveAccessibleDescription("Чтобы запустить, исправить ошибки");
});
