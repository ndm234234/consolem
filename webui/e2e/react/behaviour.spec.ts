import type { Page } from "@playwright/test";
import { applyOptions } from "../options-plan.ts";
import { expect, skipCountdown, test } from "../stand.ts";

test.use({ ui: "new" });
const CAMERA = "30000013-0000-4000-8000-000000000000";
const FOLDER = "Входные группы";

const mark = (page: Page) =>
  page
    .getByRole("checkbox", { name: `Отметить «${FOLDER}»` })
    .first()
    .click();
const rail = (page: Page, name: string) => page.locator(".rail").getByText(name, { exact: true }).click();

test("браузер без сети: экран говорит об этом, а не пуст", async ({ page, openApp, context }) => {
  await openApp();
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await context.setOffline(true);
  await rail(page, "Журнал");
  await expect(page.locator("main")).toContainText(/Нет связи|не отвечает|не удалось/i);
});

test("выборка с правкой полей ждёт, пока смотрят другой раздел", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await expect(page.getByRole("treeitem", { name: /1\. Главный вход/ }).first()).toBeVisible();
  await mark(page);
  await page.getByLabel("Имя пользователя").fill("guard");
  await expect(page.locator("#bulkFoot")).toContainText("Изменится: 1 параметр");
  await rail(page, "Журнал");
  await rail(page, "Оборудование");
  await expect(page.locator("#bulkFoot")).toContainText("Изменится: 1 параметр");
  await expect(page.getByLabel("Имя пользователя")).toHaveValue("guard");
});

test("отчёт операции: «Показать в дереве» отмечает её объекты", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await expect(page.getByRole("treeitem", { name: /1\. Главный вход/ }).first()).toBeVisible();
  await mark(page);
  await page.getByLabel("Имя пользователя").fill("guard");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (6)" }).click();
  await expect(page.getByText(/^Применено: .* · 6/)).toBeVisible({ timeout: 20_000 });
  await page.locator("#tree").press("Escape");
  await rail(page, "Журнал");
  await page.locator("#hdStatus .rs-btn").click();
  await page.getByRole("dialog").getByRole("button", { name: "Показать в дереве" }).click();
  await expect(page.locator("#selBar")).toContainText(/Отмечено \d+/);
  await expect(page.locator("#tree .n-chk.on").first()).toBeInViewport();
});

test("файл, брошенный мимо, консоль не закрывает", async ({ page, openApp }) => {
  await openApp();
  await expect(page.locator("main")).toBeVisible();
  // Строкой: в типах сценариев браузера нет
  const stopped = await page.evaluate(`["dragover", "drop"].map((type) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["a"], "a.csv"));
    const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
    return !document.querySelector("main").dispatchEvent(event);
  })`);
  expect(stopped).toEqual([true, true]);
});

test("экспорт: справочник не пришёл — форма на месте, без камер сервер не спрашивают", async ({ page, openApp }) => {
  const checks: string[] = [];
  page.on("request", (r) => r.url().includes("/exports/check") && checks.push(r.url()));
  await page.route("**/exports/reference*", (route) => route.abort());
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await expect(page.getByRole("button", { name: "Добавить камеры" })).toBeVisible();
  expect(checks).toEqual([]);
});

test("переключатель настройки: два щелчка подряд — правки нет, запросов тоже; один щелчок и «Применить» — один запрос", async ({
  page,
  openApp,
}) => {
  await openApp("#opt=sec");
  let sent = 0;
  await page.route("**/*", async (route) => {
    if (["PATCH", "PUT", "POST"].includes(route.request().method()) && !route.request().url().includes("watch")) {
      sent++;
      await new Promise((ok) => setTimeout(ok, 700));
    }
    await route.continue();
  });
  const box = page.getByRole("switch", { name: "Один вход на пользователя" });
  sent = 0;
  await box.dblclick();
  await expect(page.getByText("Не применено")).toBeHidden();
  await page.waitForTimeout(800);
  expect(sent).toBe(0);
  await box.click();
  await applyOptions(page);
  expect(sent).toBe(1);
});

test("таблица папки: «Убрать» ждёт в черновике", async ({ page, openApp }) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/operations$/.test(r.url())) sent.push(r.url());
  });
  await openApp();
  await page.getByRole("treeitem", { name: "Приоритетные" }).first().click();
  const rows = page.locator("#flCard tbody tr");
  await expect(rows.first()).toBeVisible();
  const first = await rows.first().innerText();
  await rows.first().locator("input[type=checkbox]").check();
  await page
    .locator("#flBar")
    .getByRole("button", { name: /^Убрать/ })
    .click();
  await expect(page.getByText("Убрано из папки: 1. Перенос в плане")).toBeVisible();
  await expect.poll(() => rows.allInnerTexts()).not.toContain(first);
  expect(sent).toEqual([]);
});

test("копия правила: удаление — с вводом числа и отсчётом", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.locator("#tree .n", { hasText: "Сирена по двери" }).click();
  const menu = async (item: string) => {
    await page.locator("main").getByRole("button", { name: "Ещё" }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  await menu("Дублировать");
  await expect(page.locator("h1")).toContainText("(копия)");
  await menu("Удалить…");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("(копия)»");
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await expect(page.getByText(/удаление через/)).toBeVisible();
  await expect(page.locator("h1")).toContainText("(копия)");
  await skipCountdown(page);
  await expect(page.locator("h1")).not.toContainText("(копия)");
});

test("поиск на большой системе: пока ищется новое, прежнего счёта нет", async ({ page, openApp }) => {
  // Одно ожидание ниже — до 45 с, а предел теста локально 30 с
  test.setTimeout(90_000);
  await openApp("", "large");
  const field = page.getByRole("combobox", { name: "Поиск" });
  const hint = page.locator("#filtHint");
  await field.fill("камера");
  await expect(hint).toContainText(/уже \d{3}/);
  // Щелчок по найденному счёт не меняет, как в старой; шаг по результатам — F3
  await page.locator("#tree .n-2l").first().click();
  await expect(hint).toContainText(/уже \d{3}/);
  await page.keyboard.press("F3");
  await expect(hint).toContainText(/Результат 1 из \d{3}, ищем дальше/);
  let free: () => void = () => undefined;
  const gate = new Promise<void>((ok) => (free = ok));
  await page.route("**/units?*", async (route) => {
    await gate;
    await route.continue();
  });
  await field.fill("вход 1");
  await expect(hint).toHaveText(/Ищем…/);
  free();
  await expect(hint).toContainText(/Найдено: \d+/, { timeout: 45_000 });
});
