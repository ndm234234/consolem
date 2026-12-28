import { countdownUntil, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const FOLDER = "Входные группы";
const ONE = "30000013-0000-4000-8000-000000000000";

interface Read {
  name: string;
  properties: Record<string, unknown>;
}

test.beforeEach(async ({ page, openApp }) => {
  await openApp(`#node=${ONE}&tab=gen`);
  // Дерево раскрылось до объекта: строки больше не сдвинутся
  await expect(page.getByRole("treeitem", { name: /1\. Главный вход/ }).first()).toBeVisible();
  await expect(page.locator(".ph").getByRole("button", { name: /^Детекторы \d/ })).toBeVisible();
});
const check = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("checkbox", { name: `Отметить «${name}»` }).first();

test("выборка: галочка папки, план с пропущенными, применение и отмена", async ({ page, stand }) => {
  await check(page, FOLDER).click();
  await expect(page.getByRole("heading", { name: "12 объектов" })).toBeVisible();
  await expect(page.locator("#selBar")).toContainText("Отмечено 12 из 500");
  await page.getByLabel("Имя пользователя").fill("guard");
  await expect(page.locator("#bulkFoot")).toContainText("Изменится: 1 параметр · 11 операций у 11 объектов");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("План: 12 объектов, 1 шаг");
  await expect(dialog).toContainText("5 объектов на сервере без связи. Консоль убрала их из плана");
  await expect(dialog.getByRole("cell", { name: "6 / 11" })).toBeVisible();
  await dialog.getByRole("button", { name: "Применить (6)" }).click();
  await expect(page.getByText(/^Применено: .* · 6/)).toBeVisible({ timeout: 20_000 });
  const login = async () => ((await (await fetch(`${stand.url}/units/${ONE}`)).json()) as Read).properties["login"];
  expect(await login()).toBe("guard");
  await page.locator("#hdStatus .rs-btn").click();
  await expect(page.getByRole("dialog").getByText("сервер без связи").first()).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).last().click();
  await page.locator(".ttu").getByRole("button", { name: "Отменить" }).click();
  await expect.poll(login, { timeout: 20_000 }).not.toBe("guard");
});

test("выборка: открыть объект и вернуться; Ctrl и Shift; Esc снимает", async ({ page }) => {
  const rows = page.locator("[role=treeitem]");
  await rows.filter({ hasText: "2a. Запасной вход" }).click({ modifiers: ["ControlOrMeta"] });
  await rows
    .filter({ hasText: "1. Главный вход" })
    .first()
    .click({ modifiers: ["Shift"] });
  await expect(page.getByRole("heading", { name: /объект|камер/ })).toBeVisible();
  await page
    .locator("main")
    .getByRole("link", { name: /Запасной вход/ })
    .click();
  await expect(page.locator("#selBar")).toContainText("К выборке");
  await page.getByRole("button", { name: /К выборке/ }).click();
  await expect(page.getByRole("heading", { name: /^\d+ (камер|объект)/ })).toBeVisible();
  await page.locator("#tree").press("Escape");
  await expect(page.locator("#selBar")).toHaveCount(0);
});

test("выборка: «Применить к», видео только одной модели, архив", async ({ page }) => {
  await check(page, FOLDER).click();
  await page.getByRole("button", { name: "Видео", exact: true }).click();
  await page.getByRole("button", { name: /Править только Dahua IPC-HFW5831/ }).click();
  await expect(page.getByText(/Изменения получат 3 из 12/)).toBeVisible();
  await expect(page.getByLabel("Разрешение")).toBeVisible();
  await page.getByRole("button", { name: "Архив", exact: true }).click();
  await page.getByLabel("Режим", { exact: true }).selectOption({ label: "Всегда" });
  await expect(page.locator("#bulkFoot")).toContainText("Изменится: 1 параметр");
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(page.locator("#bulkFoot")).toContainText("Ничего не изменено");
});

test("выборка: имена по шаблону, CSV, удаление с числом", async ({ page }) => {
  await check(page, FOLDER).click();
  const more = page.locator("main").getByRole("button", { name: "Ещё" });
  await more.click();
  await page.getByRole("menuitem", { name: /Переименовать по шаблону/ }).click();
  await page.getByLabel("Шаблон имени").selectOption("vendor-model");
  await expect(page.locator(".bk-prev")).toContainText("Hikvision DS-2CD2143G2");
  await page.getByRole("button", { name: "В план" }).click();
  await expect(page.getByRole("dialog")).toContainText("Имена по шаблону");
  await page.getByRole("dialog").getByRole("button", { name: "Назад" }).click();
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeEnabled();
  const file = page.waitForEvent("download");
  await more.click();
  await page.getByRole("menuitem", { name: "Экспорт выборки в CSV (12)" }).click();
  expect((await file).suggestedFilename()).toBe("vyborka-12.csv");
  await expect(page.getByText("CSV: 12 строк")).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "Удалить… (12)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("12");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toBeEnabled();
});

test("над объектом идёт операция: плана его карточки нет", async ({ page }) => {
  // Операция не кончается
  await page.route("**/operations/*", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...((await answer.json()) as object), state: "running" } });
  });
  const conn = page.getByRole("region", { name: "Подключение" });
  await conn.getByLabel("IP-адрес", { exact: true }).fill("10.9.9.9");
  await check(page, FOLDER).click();
  await page.getByLabel("Имя пользователя").fill("guard");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (6)" }).click();
  await expect(page.locator("#tree").getByText("выполняется операция").first()).toBeVisible();
  await page.locator("#tree").press("Escape");
  await page
    .getByRole("treeitem", { name: /1\. Главный вход/ })
    .first()
    .click();
  const showPlan = page.getByRole("button", { name: /^Показать план/ });
  await expect(showPlan).toBeDisabled();
  await expect(showPlan).toHaveAttribute("title", "Консоль выполняет групповую операцию над объектом");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Консоль всё ещё спрашивает об операции
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

// И-142: режим отметки оставался, и щелчок по домену отмечал весь домен
test("удалили отмеченные: режим отметки выключен, щелчок по домену открывает его страницу", async ({
  page,
  openApp,
}) => {
  await page.clock.install();
  await openApp(`#node=${ONE}&tab=gen`);
  await check(page, "Главный вход").click();
  await check(page, "Запасной вход").click();
  await expect(page.locator("#selBar")).toContainText("Отмечено 2");
  await page.locator("#tree").press("Delete");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("2");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.locator("#selBar")).toHaveCount(0);
  await countdownUntil(page, page.getByText("2 объекта — удалено"));

  await page.getByRole("treeitem", { name: "Домен 1" }).locator(".nm").click();
  await expect(page.getByRole("heading", { name: /^\d+ объект/ })).toHaveCount(0);
  await expect(page.locator("#selBar")).toHaveCount(0);
  await expect(page.locator(".tabs").getByRole("button", { name: "Лицензии", exact: true })).toBeVisible();
});
