import type { Page } from "@playwright/test";
import { clickApply, expect } from "./stand.ts";

// Правки «Опций» ждут в плане: подвал раздела показывает их со всех страниц и открывает окно плана.

/** Подвал раздела: что не применено. */
export const foot = (page: Page) => page.locator("#cardFoot");
/** Окно плана раздела. */
export const planOf = (page: Page) => page.getByRole("dialog").filter({ hasText: "План — Опции" });

export async function openPlan(page: Page) {
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  await expect(planOf(page).getByRole("button", { name: /^Применить/ })).toBeEnabled();
  return planOf(page);
}
/** «Показать план» → «Применить» → сервер записал всё, правок не осталось. */
export async function applyOptions(page: Page) {
  const plan = await openPlan(page);
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  await expect(foot(page)).toBeHidden();
}
/** «Отменить» в уведомлении о применённом плане. */
export const undoOptions = (page: Page) =>
  page
    .locator(".ttu")
    .filter({ hasText: /^Применено/ })
    .last()
    .getByRole("button", { name: "Отменить" })
    .click();
