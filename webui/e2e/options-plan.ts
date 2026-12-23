import type { Locator, Page } from "@playwright/test";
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

export interface Domain {
  uid: string;
  name: string;
  status?: { link?: string };
  properties: {
    keep?: { eventsDays?: number; alarmsDays?: number; sysLogDays?: number };
    alarm?: { domainEvents?: string[]; reactMin?: number | null; onLayoutMin?: number | null };
    ntp?: { enabled?: boolean; server?: string | null; tz?: string };
    export?: { orientation?: string; fontSize?: number; blocks?: unknown };
  };
}
export const domainsOf = async (url: string) =>
  ((await (await fetch(`${url}/units?kind=domain`)).json()) as { items: Domain[] }).items;
export const isOnline = (d: Domain) => d.status?.link !== "offline";
/** Строка опции на странице. */
export const rowOf = (page: Page, label: string) =>
  page.locator(".op-row").filter({ has: page.getByLabel(label, { exact: true }) });
export const openPage = (page: Page, name: string) => page.locator("#aside").getByRole("button", { name }).click();
export const type = async (field: Locator, value: string) => {
  await field.fill(value);
  await field.press("Enter");
};
/** Правка другого администратора. */
export async function foreign(url: string, path: string, body: object) {
  const { version } = (await (await fetch(url + path)).json()) as { version: string };
  const answer = await fetch(url + path, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
    body: JSON.stringify(body),
  });
  expect(answer.status).toBe(200);
}
