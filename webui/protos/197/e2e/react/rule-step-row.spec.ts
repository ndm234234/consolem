import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Находки прохода за человека 2026-12-16: окно выбора камеры, кнопки шага, дробное число
test.use({ ui: "new" });

const openRule = async (page: Page) => {
  await page
    .getByRole("navigation", { name: "Разделы", exact: true })
    .getByText("Автоматизация", { exact: true })
    .click();
  await page.getByRole("treeitem", { name: "Охрана входа ночью" }).click();
};
/** Окно выбора камер первого действия, без прежних отметок */
const cleanPick = async (page: Page) => {
  await stepOf(page, 1)
    .getByRole("button", { name: /^2 камеры/ })
    .click();
  const dialog = page.getByRole("dialog", { name: /^Выбрать:/ });
  await dialog.getByRole("button", { name: "Снять всё" }).click();
  return dialog;
};
const stepOf = (page: Page, n: number) => page.getByRole("group", { name: `Действие ${n}`, exact: true });

test("окно выбора: камеру ищут и при «Устройство из события», «Готово» стоит на месте", async ({ page, openApp }) => {
  await openApp();
  await openRule(page);
  // Такой же список есть в ветках шага «Ждать событие»: нужен последний, у самого правила
  await page.getByLabel("Добавить действие", { exact: true }).last().selectOption("Проверить архив");
  const step = stepOf(page, 4);
  await step.getByRole("button", { name: "Устройство из события" }).click();
  const dialog = page.getByRole("dialog", { name: /^Выбрать:/ });
  const source = dialog.getByRole("radio", { name: /^Устройство из события/ });
  const done = dialog.getByRole("button", { name: "Готово" });
  await expect(source).toBeChecked();
  await expect(dialog.getByRole("tree")).toBeVisible();
  // Окно появляется плавно: место кнопки берут, когда она встала
  let at = await done.boundingBox();
  await expect
    .poll(async () => {
      const was = at;
      at = await done.boundingBox();
      return was?.y === at?.y;
    })
    .toBe(true);
  await dialog.getByLabel("Поиск").fill("перег");
  const camera = dialog.getByRole("checkbox", { name: /^Переговорная/ });
  await expect(camera).toBeVisible();
  expect(await done.boundingBox()).toEqual(at);
  // Камера заменяет «Устройство из события»
  await camera.click();
  await expect(dialog.getByText("Выбрано отдельно")).toBeVisible();
  expect(await done.boundingBox()).toEqual(at);
  await dialog.getByLabel("Поиск").fill("");
  await expect(source).not.toBeChecked();
  await done.click();
  await expect(step.getByRole("button", { name: "Переговорная" })).toBeVisible();
});

for (const width of [1440, 1366])
  test(`кнопки шага — в конце первой строки, ширина ${width}`, async ({ page, openApp }) => {
    await page.setViewportSize({ width, height: 900 });
    await openApp();
    await openRule(page);
    await stepOf(page, 1).getByLabel("Вид пункта 1").selectOption("Проверить архив");
    for (const n of [1, 2, 3]) {
      const step = stepOf(page, n);
      const kind = await step.getByLabel(`Вид пункта ${n}`).boundingBox();
      const remove = await step.getByRole("button", { name: /^Убрать (пункт|шаг)/ }).boundingBox();
      if (!kind || !remove) throw new Error(`шаг ${n} не на экране`);
      expect(Math.abs(kind.y + kind.height / 2 - remove.y - remove.height / 2)).toBeLessThan(4);
      // Поля под кнопки не заходят
      const up = await step.getByRole("button", { name: /^Выше/ }).boundingBox();
      for (const field of await step.locator("input, select").all()) {
        const box = await field.boundingBox();
        if (box && up) expect(box.x + box.width).toBeLessThanOrEqual(up.x);
      }
    }
  });

test("дробное число в целом поле: отказ у поля и в плане, до сервера не доходит", async ({ page, openApp }) => {
  await openApp();
  await openRule(page);
  const step = stepOf(page, 1);
  await step.getByLabel("Вид пункта 1").selectOption("Проверить архив");
  await step.getByLabel("Вид детектора").selectOption("Движение");
  await step.getByLabel(/^Секунд до события/).fill("1.5");
  await expect(step.getByRole("alert")).toHaveText("Введите целое число.");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog", { name: /^План/ });
  await expect(plan).toContainText("«Проверить архив»: в поле «Секунд до события» может быть только целое число.");
  await expect(plan.getByRole("button", { name: /^Применить/ })).toBeDisabled();
});

test("кнопки шага: у действия над областью — на линии со списком действий", async ({ page, openApp }) => {
  await openApp();
  await openRule(page);
  const dialog = await cleanPick(page);
  await dialog.locator("[role=treeitem][aria-checked=false]").first().click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  const step = stepOf(page, 1);
  // Под кнопкой области — сколько в ней камер: строка шага выше обычной
  await expect(step.locator(".rl-live")).toBeVisible();
  const kind = await step.getByLabel("Вид пункта 1").boundingBox();
  const remove = await step.getByRole("button", { name: /^Убрать (пункт|шаг)/ }).boundingBox();
  expect(Math.abs((kind?.y ?? 0) - (remove?.y ?? 99))).toBeLessThan(4);
});

test("пресет: из списка уходит числом, набранный вручную проверяют у поля", async ({ page, openApp, stand }) => {
  await openApp();
  await openRule(page);
  const step = stepOf(page, 1);
  await step.getByLabel("Вид пункта 1").selectOption("Встать в пресет");
  // Камер две — списка пресетов нет, номер набирают
  const typed = step.getByRole("spinbutton", { name: "Пресет №", exact: true });
  await typed.fill("1.5");
  await expect(step.getByRole("alert")).toHaveText("Введите целое число.");
  await typed.fill("");
  const dialog = await cleanPick(page);
  await dialog.getByLabel("Поиск").fill("Главный вход");
  await dialog
    .getByRole("checkbox", { name: /^Главный вход/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await step.getByRole("combobox", { name: "Пресет №", exact: true }).selectOption("2 · Парковка");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog", { name: /^План/ });
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(plan).toHaveCount(0);
  const { items } = (await (await fetch(`${stand.url}/rules`)).json()) as {
    items: { name: string; steps: { params?: object }[] }[];
  };
  expect(items.find((r) => r.name === "Охрана входа ночью")?.steps[0]?.params).toMatchObject({ preset: 2 });
});

test("окно «Несколько событий…»: поле «Где» не прыгает при поиске", async ({ page, openApp }) => {
  await openApp();
  await openRule(page);
  await page.getByRole("button", { name: "Несколько событий…" }).click();
  const dialog = page.getByRole("dialog");
  const where = dialog.locator("select");
  await expect(where).toBeVisible();
  await expect(dialog.getByRole("treeitem").first()).toBeVisible();
  // Окно появляется плавно. Не waitForFunction: его повторную проверку запрещает CSP страницы
  await expect.poll(() => page.evaluate("document.getAnimations().every((a) => a.playState !== 'running')")).toBe(true);
  const at = await where.boundingBox();
  await dialog.getByLabel("Поиск событий").fill("дым");
  await expect.poll(() => dialog.getByRole("treeitem").count()).toBeLessThan(8);
  expect(await where.boundingBox()).toEqual(at);
});
