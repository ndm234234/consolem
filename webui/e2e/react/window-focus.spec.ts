import type { Page } from "@playwright/test";
import { main, target, withRules } from "../app/rules-stand.ts";
import { expect, test } from "../stand.ts";

// Ввод сразу после щелчка не теряется и на медленной машине: фокус в поиске окна не ждёт следующего кадра.
// Кадр здесь задержан нарочно: на быстрой машине он приходит раньше первой буквы, и ошибки не видно
const CAMERA = "30000121-0000-4000-8000-000000000000";
const NAME = "Окно: фокус в поиске";

const slowFrames = (page: Page) =>
  page.addInitScript(`const frame = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (act) => frame(() => setTimeout(() => act(performance.now()), 300));`);
const openRules = (page: Page) =>
  page.getByRole("navigation", { name: "Разделы" }).getByRole("tab", { name: "Автоматизация" }).click();
const row = (page: Page, name: RegExp) => page.getByRole("treeitem", { name });

async function openRule(page: Page, openApp: () => Promise<void>, url: string) {
  await slowFrames(page);
  await openApp();
  const trigger = {
    source: "unit",
    kinds: ["camera"],
    event: "motion",
    target: target([{ uid: CAMERA }]),
    match: {},
  };
  await withRules(page, url, [{ name: NAME, enabled: false, triggers: [trigger] }], NAME);
}

test("окно выбора устройств: ввод сразу после щелчка — в поиске, после Esc фокус снова на кнопке", async ({
  page,
  openApp,
  stand,
}) => {
  await openRule(page, openApp, stand.url);
  const button = main(page)
    .getByRole("button", { name: /Ворота №1/ })
    .first();
  await button.click();
  await page.keyboard.type("Главный");
  const search = page.getByRole("dialog").getByRole("textbox");
  await expect(search).toHaveValue("Главный");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("окно «Выбрать события»: ввод сразу после щелчка — в поиске", async ({ page, openApp, stand }) => {
  await openRule(page, openApp, stand.url);
  await main(page).getByRole("button", { name: "Несколько событий…" }).click();
  await page.keyboard.type("движение");
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Поиск событий" })).toHaveValue("движение");
});

test("удаление правила: число сразу после щелчка — в поле", async ({ page, openApp }) => {
  await slowFrames(page);
  await openApp();
  await openRules(page);
  await row(page, /Сирена по двери/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить…", exact: true }).click();
  await page.keyboard.type("1");
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("textbox")).toHaveValue("1");
  await expect(ask.getByRole("button", { name: "Удалить" })).toBeEnabled();
});

// Вопрос открывают и клавишей Enter: встань фокус на кнопку сразу, то же нажатие выбрало бы ответ само
test("вопрос о черновике, открытый клавишей Enter, ждёт ответа", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, /Сирена по двери/).click();
  const rate = page.getByLabel("Запусков в минуту");
  await rate.fill("9");
  await row(page, /Открыть шлагбаум/).focus();
  await page.keyboard.press("Enter");
  const ask = page.getByRole("dialog", { name: "Изменения не применены" });
  await expect(ask.getByRole("button", { name: "Сбросить и перейти" })).toBeFocused();
  await ask.getByRole("button", { name: "Остаться" }).click();
  await expect(rate).toHaveValue("9");
});
