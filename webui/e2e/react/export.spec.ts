import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Job {
  state: string;
  request: { format: string; mode: string; cameras: unknown[]; titles?: { fields: string[] }; quality?: object };
}
// Записи стенда — по три часа из четырёх: берём время, за которое запись точно есть
const CELL = 4 * 3_600_000;
test.beforeEach(({ page }) => page.clock.install({ time: Math.floor(Date.now() / CELL) * CELL - CELL / 2 }));
const jobs = async (url: string) =>
  ((await (await fetch(`${url}/exports?mine=true`)).json()) as { items: Job[] }).items;

const order = async (page: Page, cameras: number) => {
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  for (let i = 0; i < cameras; i++) await page.locator(".exp-ti input").nth(i).check();
  await page.keyboard.press("Escape");
  await expect(page.getByText(/^около /)).toBeVisible();
};
const go = (page: Page) => page.locator(".main-actions").getByRole("button", { name: "Экспорт" });

test("видео двух камер: заказ, ход, файл, ещё раз, удалить", async ({ page, openApp, stand }) => {
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await expect(go(page)).toBeDisabled();
  await order(page, 2);
  await expect(page.getByText("Склеить 2 камеры в один файл")).toBeVisible();
  await page.getByRole("tab", { name: "Качество видео" }).click();
  await page.getByLabel("Разрешение видео").selectOption("640x360");
  await expect(page.getByText(/с перекодированием/)).toBeVisible();
  await page.getByRole("tab", { name: "Титры" }).click();
  await page.getByLabel("Имя камеры", { exact: true }).check();
  await go(page).click();

  const row = page.locator("#tree .n", { hasText: "видео MKV" });
  await expect(row).toHaveAttribute("aria-current", "page");
  const file = page.getByRole("button", { name: "Скачать" });
  await expect(file).toBeVisible({ timeout: 20_000 });
  const [job] = await jobs(stand.url);
  expect(job?.request).toMatchObject({
    quality: { resolution: "640x360" },
    titles: { fields: ["dateTime", "cameraName"] },
  });
  const download = page.waitForEvent("download");
  await file.click();
  expect((await download).suggestedFilename()).toContain(".mkv");

  await page.getByRole("button", { name: "Ещё раз с этими настройками" }).click();
  await expect(page.locator(".exp-cam")).toHaveCount(2);
  await page.getByRole("tab", { name: /Качество видео/ }).click();
  await expect(page.getByLabel("Разрешение видео")).toHaveValue("640x360");

  await row.click();
  await page.getByRole("button", { name: "Удалить" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить" }).click();
  await expect(row).toContainText("удаляется");
  await expect(row).toBeHidden({ timeout: 20_000 });
  expect(await jobs(stand.url)).toHaveLength(0);
});

// Проход за человека 2026-12-16: после первой отметки список уезжал вниз, и второй щелчок попадал в соседнюю камеру
test("список камер стоит на месте, пока в нём выбирают", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  const boxes = page.locator(".exp-ti input");
  const second = await boxes.nth(1).boundingBox();
  if (!second) throw new Error("списка нет");
  await boxes.nth(0).check();
  await expect(page.locator(".exp-cam")).toHaveCount(1);
  await page.mouse.click(second.x + second.width / 2, second.y + second.height / 2);
  await expect(page.locator(".exp-cam")).toHaveCount(2);
  expect(await boxes.nth(1).boundingBox()).toEqual(second);
});

test("ошибки у полей: время, имя, конец раньше начала", async ({ page, openApp }) => {
  await openApp();
  await order(page, 1);
  const end = page.getByLabel("Конец");
  const value = await end.inputValue();
  await end.fill("завтра");
  await end.press("Enter");
  await expect(page.getByText("Время — в виде 26.10.2026 11:12:01")).toBeVisible();
  await expect(end).toHaveValue(value);
  await end.fill("01.12.2026 10:00:00");
  await end.press("Enter");
  await expect(page.getByText("Конец раньше начала")).toBeVisible();
  await expect(go(page)).toBeDisabled();
  await end.fill(value);
  await end.press("Enter");
  await expect(go(page)).toBeEnabled();
  await page.getByLabel("Имя файла").fill("");
  await expect(page.getByText("Имя файла не может быть пустым")).toBeVisible();
  await expect(go(page)).toBeDisabled();
});

test("кадр: специальные опции недоступны, «Печать» — задание PDF", async ({ page, openApp, stand }) => {
  await openApp();
  await order(page, 1);
  await page.getByLabel("Формат").selectOption("jpg");
  await expect(page.getByRole("tab", { name: "Специальные опции" })).toBeDisabled();
  await expect(page.getByText("Время кадра")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Печать" }).click();
  expect((await download).suggestedFilename()).toContain(".pdf");
  expect((await jobs(stand.url))[0]?.request).toMatchObject({ format: "pdf", mode: "frame" });
});

test("готовый экспорт виден из другого раздела", async ({ page, openApp }) => {
  await openApp();
  await order(page, 1);
  await go(page).click();
  await page.getByRole("tab", { name: "Журнал" }).click();
  await expect(page.getByText(/Экспорт готов/)).toBeVisible({ timeout: 20_000 });
  await page.locator(".ttu").getByRole("button", { name: "Показать" }).click();
  await expect(page.getByRole("heading", { name: /видео MKV/ })).toBeVisible();
});

test("убрали камеру — её детекторов в заказе нет", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  await page.getByPlaceholder("Поиск камеры").fill("Главный вход");
  await page.getByRole("checkbox", { name: "Главный вход", exact: true }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Выделение" }).click();
  await page.getByRole("button", { name: "Выбрать детекторы" }).click();
  await page.locator(".exp-ti input").first().check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Выбрано: 1" })).toBeVisible();
  await page.getByRole("tab", { name: "Основное" }).click();
  await page
    .locator(".exp-cam", { hasText: "Главный вход" })
    .getByRole("button", { name: /^Убрать/ })
    .click();
  await page.getByRole("tab", { name: "Выделение" }).click();
  await expect(page.getByRole("button", { name: "Выбрать детекторы" })).toBeVisible();
});
