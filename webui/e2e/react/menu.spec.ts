import type { Page } from "@playwright/test";
import { expect, skipCountdown, test } from "../stand.ts";

test.use({ ui: "new" });
const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem").filter({ hasText: name }).first();
const exists = async (url: string, name: string) =>
  ((await (await fetch(`${url}/units?kind=folder&limit=1000`)).json()) as { items: { name: string }[] }).items.some(
    (u) => u.name === name,
  );

test("меню строки: переименовать — правка ждёт плана", async ({ page, openApp }) => {
  await openApp();
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переименовать" }).click();
  // Поле открывается, когда консоль прочитала право на объект
  await expect(page.getByRole("treeitem").getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Обход");
  await page.keyboard.press("Enter");
  await expect(row(page, /^Обход/).locator(".draft-chip")).toBeVisible();
});

test("удаление: ввод числа, отсчёт, отмена и удаление", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  const ask = async () => {
    await row(page, "Инвентаризация").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Удалить папку" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Удалить" })).toBeDisabled();
    await dialog.getByRole("textbox").fill("1");
    await dialog.getByRole("button", { name: "Удалить" }).click();
  };
  await ask();
  await expect(page.getByText(/удаление через/)).toBeVisible();
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(page.getByText(/удаление через/)).toHaveCount(0);
  expect(await exists(stand.url, "Инвентаризация")).toBe(true);
  await ask();
  await skipCountdown(page);
  await expect(page.getByText("«Инвентаризация» — удалено")).toBeVisible();
  await expect(row(page, "Инвентаризация")).toHaveCount(0);
  expect(await exists(stand.url, "Инвентаризация")).toBe(false);
});

test("перенос папки: вырезать и вставить", async ({ page, openApp }) => {
  await openApp();
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: /Вырезать/ }).click();
  await row(page, "Инвентаризация").click({ button: "right" });
  await page.getByRole("menuitem", { name: /Вставить сюда/ }).click();
  await expect(page.getByText("Папка перемещена в «Инвентаризация»: «Ночной обход»")).toBeVisible();
});

test("микрофон переносят к другой камере через план", async ({ page, openApp, stand }) => {
  const mic = "30000014-0000-4000-8000-000000000000";
  const parent = async () =>
    ((await (await fetch(`${stand.url}/units/${mic}`)).json()) as { parentId: string }).parentId;
  const was = await parent();
  await openApp(`#node=${mic}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Перенести к камере…" }).click();
  await page.getByLabel("Найти камеру").fill("Вид на полосу");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByRole("dialog").getByText("Перенести к камере")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect.poll(parent).not.toBe(was);
});

test("«Ещё» открыли раньше, чем прочитан родитель: пункты приходят в открытое меню", async ({
  page,
  openApp,
  stand,
}) => {
  const mic = "30000014-0000-4000-8000-000000000000";
  const { parentId } = (await (await fetch(`${stand.url}/units/${mic}`)).json()) as { parentId: string };
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(new RegExp(`/units/${parentId}(\\?|$)`), async (route) => {
    await held;
    await route.continue();
  });
  await openApp(`#node=${mic}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await expect(page.getByRole("menuitem", { name: "Переименовать" })).toBeVisible();
  release();
  await expect(page.getByRole("menuitem", { name: "Перенести к камере…" })).toBeVisible();
});

test("крестик закрывает окно, план остаётся; у вопроса крестика нет", async ({ page, openApp }) => {
  await openApp("#node=30000082-0000-4000-8000-000000000000&tab=gen");
  await page.getByLabel("Порт", { exact: true }).fill("2556");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog", { name: /^План/ });
  const cross = plan.getByRole("button", { name: "Закрыть", exact: true });
  await expect(cross).toBeVisible();
  await expect(cross).not.toBeFocused();
  await cross.click();
  await expect(plan).toHaveCount(0);
  await expect(page.locator("#cardFoot")).toContainText("Не применено");
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Удалить/ }).click();
  const ask = page.getByRole("dialog", { name: /Удалить/ });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole("button", { name: "Закрыть", exact: true })).toHaveCount(0);
});
