import type { Page } from "@playwright/test";
import { expect } from "../stand.ts";

// Правила для сценариев раздела «Автоматизация»: кладём на стенд через API и открываем
export const target = (include: object[]) => ({ include, exclude: [], gone: [], fromEvent: false });
const BASE = {
  enabled: true,
  logOnly: false,
  logOnlySince: null,
  start: "event",
  runMode: "always",
  operatorMenu: false,
  ratePerMinute: 6,
  windowSec: 0,
  runAt: null,
  repeat: "skip",
  triggers: [],
  conditions: [],
  steps: [],
  owner: "root",
  purpose: "",
  serverId: null,
  runAsRoleId: null,
  allowChain: true,
};
export const main = (page: Page) => page.locator("#main");

/** Правила — на стенд, затем страница заново и правило открыто */
export async function withRules(page: Page, url: string, rules: object[], open: string) {
  for (const rule of rules) {
    const res = await fetch(`${url}/rules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...BASE, ...rule }),
    });
    expect(res.status).toBe(201);
  }
  await page.reload();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByText(open, { exact: true }).first().click();
  await expect(main(page).getByRole("heading", { name: open })).toBeVisible();
}
