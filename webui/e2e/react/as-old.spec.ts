import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Расхождения со старой консолью, которые теряли ввод или меняли не те данные
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const CAMERA = id(30000013);
const RECORDER = id(30000046);
const DOMAIN = id(10000001);
const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem").filter({ hasText: name }).first();
const slice = (page: Page, name: RegExp) => page.locator(".ph").getByRole("button", { name }).click();

test("дерево: Esc при переименовании не сохраняет имя", async ({ page, openApp }) => {
  await openApp();
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переименовать" }).click();
  await page.keyboard.type("Обход");
  await page.keyboard.press("Escape");
  await expect(row(page, "Ночной обход")).toBeVisible();
  await expect(page.locator(".draft-chip")).toHaveCount(0);
});

test("регистратор кладут в папку вместе с камерами", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=gen`);
  const list = page.locator("main select.lst-add").last();
  const folder = list.locator("option", { hasText: "Входные группы" }).first();
  await list.selectOption(await folder.getAttribute("value"));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Добавить рег/ })
    .click();
  await page.getByRole("button", { name: /Показать план/ }).click();
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().startsWith(`${stand.url}/operations`));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  const { items } = (await sent).postDataJSON() as { items: unknown[] };
  expect(items.length).toBeGreaterThan(1);
});

test("камера, «Архив»: закрытое для записи хранилище не предлагают", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  const add = storages.getByLabel("Привязать к хранилищу");
  await expect(add.locator("option", { hasText: "Сетевое хранилище" }).first()).toBeAttached();
  await expect(add.locator("option", { hasText: "Отчётность" })).toHaveCount(0);
});

test("мастер устройств помнит отбор по дороге к плану и обратно", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  await expect(page.getByText(/Консоль закончила поиск/)).toBeVisible();
  await page.getByPlaceholder("Поиск в найденном").fill("172.19");
  await page.getByRole("dialog").getByLabel("Отметить все").check();
  await page.getByRole("button", { name: "В план (2)" }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Назад" }).click();
  await expect(page.getByPlaceholder("Поиск в найденном")).toHaveValue("172.19");
});

test("срез «Серверы» из камеры открывает её домен", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}`);
  await slice(page, /^Серверы/);
  const head = page.locator("main .hd");
  await expect(head.getByRole("button", { name: "Топология" })).toBeVisible();
});

test("дерево: «Нераспределённые» принимают в домен все сразу", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}`);
  await slice(page, /^Серверы/);
  await row(page, "Нераспределённые").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: /^Добавить все в домен/ })).toBeVisible();
});

test("поиск прячет открытый объект: карточка говорит об этом и сбрасывает отбор", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}`);
  await page.locator("#gq").fill("Вахта");
  await expect(page.getByText("Текущие фильтры скрывают объект.")).toBeVisible();
  await page.getByRole("button", { name: "Сбросить фильтры" }).click();
  await expect(page.locator("#gq")).toHaveValue("");
  await expect(page.getByText("Текущие фильтры скрывают объект.")).toHaveCount(0);
});
