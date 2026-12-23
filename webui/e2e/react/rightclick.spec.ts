import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const items = (page: Page) => page.getByRole("menuitem");
const has = async (page: Page, ...names: (string | RegExp)[]) => {
  for (const name of names) await expect(items(page).filter({ hasText: name }).first()).toBeVisible();
};

test("правый щелчок: карточка, строка таблицы, поле, текст", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("treeitem", { name: "Инвентаризация" }).first().locator(".nm").click();
  const tr = page.locator("main tr[data-unit]").first();
  await tr.click({ button: "right" });
  await has(page, "Открыть в новой вкладке", "Вырезать", "Переименовать");
  await page.keyboard.press("Escape");
  await page.locator("main .sc").click({ button: "right", position: { x: 3, y: 3 } });
  await has(page, "Удалить папку");
  await page.keyboard.press("Escape");

  await page.locator("#gq").fill("абв");
  await page.locator("#gq").click({ button: "right" });
  await has(page, "Вырезать", "Копировать", "Вставить", "Выделить всё");
  await items(page).filter({ hasText: "Выделить всё" }).click();
  await expect.poll(() => page.evaluate<string>("getSelection().toString()")).toBe("абв");
});

test("правый щелчок: меню домена, «Без папки», роль, автоматизация", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("treeitem", { name: "Домен 1" }).first().click({ button: "right" });
  await expect(items(page).first()).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Открыть", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("treeitem", { name: "Без папки" }).first().click({ button: "right" });
  await has(page, /^Открыть$/, "Открыть в новой вкладке");
  await page.keyboard.press("Escape");

  await page.locator(".rail").getByText("Права").click();
  await page.locator("main tbody tr").nth(1).locator("td").nth(1).click({ button: "right" });
  await has(page, /^Открыть$/, "Сравнить роли");
  await page.keyboard.press("Escape");

  await page.locator(".rail").getByText("Автоматизация").click();
  const list = page.locator("aside #tree, aside .tree").first();
  const box = await list.boundingBox();
  if (!box) throw new Error("нет списка правил");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4, { button: "right" });
  await has(page, "Новое правило", "Проверить все правила");
});

test("правый щелчок по пустому месту дерева «Прав»: новая роль, пользователь, группа", async ({ page, openApp }) => {
  // Строк в дереве больше, чем входит в обычное окно: пустое место — под ними
  await page.setViewportSize({ width: 1366, height: 2400 });
  await openApp();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  const tree = page.getByRole("complementary").getByRole("tree");
  await expect(tree.getByRole("treeitem", { name: /^Проверка \d/ })).toBeVisible();
  const empty = async () => {
    const box = await tree.boundingBox();
    if (!box) throw new Error("нет дерева прав");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8, { button: "right" });
  };
  const dialog = page.getByRole("dialog");
  for (const [item, title] of [
    ["Новая роль", "Новая роль"],
    ["Новый пользователь", "Новый пользователь"],
    ["Новая группа", "Новая группа пользователей"],
  ] as const) {
    await empty();
    await expect(items(page)).toHaveCount(3);
    await items(page).filter({ hasText: item }).click();
    await expect(page.getByRole("dialog", { name: title, exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toHaveCount(0);
  }
});
