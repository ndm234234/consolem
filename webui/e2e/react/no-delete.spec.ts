import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Система без операций удаления (deleteObjects, deleteUnit): «Удалить» нет ни в меню дерева, ни в карточке.
// Пробел D опыта 2 (docs/tests-reorg.md, 4.6, О22): canDelete показывал «Удалить» без операций — ни один тест не падал.
test.use({ ui: "new" });

const FOLDER = "Инвентаризация";
const row = (page: Page) => page.locator("#tree .n", { hasText: FOLDER }).first();

/** Стенд — набор demo без операций удаления; страница открыта заново. */
async function withoutDelete(page: Page, url: string) {
  const demo = JSON.parse(
    await readFile(path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json"), "utf8"),
  ) as { reference: { capabilities: { operations: string[] } } };
  const { operations } = demo.reference.capabilities;
  const fixturePatch = {
    reference: { capabilities: { operations: operations.filter((o) => o !== "deleteObjects" && o !== "deleteUnit") } },
  };
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", fixturePatch, freezeClock: false }),
  });
  if (!res.ok) throw new Error(`Стенд не сбросился: ${res.status} ${await res.text()}`);
  await page.reload();
}

test("без операций удаления: в меню дерева и в карточке папки «Удалить» нет", async ({ page, openApp, stand }) => {
  await openApp();
  // Сверка: в обычной системе пункт есть
  await row(page).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Удалить папку" })).toBeVisible();
  await page.keyboard.press("Escape");

  await withoutDelete(page, stand.url);
  await row(page).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Удалить/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await row(page).click();
  const more = page.locator("main").getByRole("button", { name: "Ещё" });
  if (await more.count()) {
    await more.first().click();
    await expect(page.getByRole("menuitem", { name: /^Удалить/ })).toHaveCount(0);
  }
  await expect(page.locator("main").getByRole("button", { name: /^Удалить/ })).toHaveCount(0);
});
