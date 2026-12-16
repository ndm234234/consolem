import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Переходы по разделам: ушли и вернулись — место и отбор те же; перезагрузили — черновики мастеров на месте
test.use({ ui: "new" });
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const rail = async (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Разделы", exact: true }).getByText(name, { exact: true }).first().click();
const aside = (page: Page, name: string) => page.locator("aside").getByText(name, { exact: true }).first();
const main = (page: Page) => page.locator("main");
const title = (page: Page) => main(page).locator("h1, h2").first();
const slice = (page: Page, name: RegExp) => page.locator(".ph").getByRole("button", { name }).click();

/** Поставить место в разделе и проверить, что оно стоит. */
interface Section {
  name: string;
  section: string;
  put: (page: Page) => Promise<void>;
  see: (page: Page) => Promise<void>;
}
type Go = (page: Page) => Promise<void>;
const searched = (section: string, name: string, find: string, go: Go): Section => ({
  name,
  section,
  put: async (page) => {
    await go(page);
    await main(page).getByPlaceholder(find).fill("а");
  },
  see: async (page) => expect(main(page).getByPlaceholder(find)).toHaveValue("а"),
});
const titled = (section: string, row: string, text: string): Section => ({
  name: row,
  section,
  put: async (page) => aside(page, row).click(),
  see: async (page) => expect(title(page)).toContainText(text),
});
const tabbed = (section: string, name: string, tab: string, go?: Go): Section => ({
  name,
  section,
  put: async (page) => {
    await go?.(page);
    await main(page).locator(".tab", { hasText: tab }).first().click();
  },
  see: async (page) => expect(main(page).locator(".tab.on").first()).toContainText(tab),
});

const SECTIONS: Section[] = [
  searched("Оборудование", "Детекторы", "Имя, вид, камера или модель…", (page) => slice(page, /^Детекторы/)),
  tabbed("Оборудование", "Хранилища", "Встроенные хранилища", (page) => slice(page, /^Хранилища/)),
  searched("Права", "Пользователи", "Поиск по логину, имени, e-mail и роли", (page) =>
    aside(page, "Пользователи").click(),
  ),
  tabbed("Права", "роль", "История", (page) => aside(page, "Оператор").click()),
  titled("Автоматизация", "Расписания", "Рабочие дни"),
  titled("Опции", "Лицензии", "Лицензии"),
  tabbed("Экспорт", "заказ", "Качество видео"),
];

for (const { name, section, put, see } of SECTIONS)
  test(`${section}, ${name}: ушли в каждый раздел и вернулись — то же место`, async ({ page, openApp }) => {
    await openApp();
    await rail(page, section);
    await put(page);
    await see(page);
    for (const other of ["Оборудование", "Права", "Автоматизация", "Журнал", "Экспорт", "Опции", "Обучение"]) {
      if (other === section) continue;
      await rail(page, other);
      await rail(page, section);
      await see(page);
    }
    // Память — до перезагрузки
    await page.reload();
    await expect(title(page)).toContainText("Домен 1");
    await expect(main(page).locator(".tab.on").first()).toHaveText(/Общие/);
  });

test("роль: вкладка держится от роли к роли", async ({ page, openApp }) => {
  await openApp();
  await rail(page, "Права");
  await aside(page, "Охрана").click();
  await main(page).locator(".tab", { hasText: "История" }).click();
  await aside(page, "Оператор").click();
  await expect(title(page)).toContainText("Оператор");
  await expect(main(page).locator(".tab.on")).toContainText("История");
});

test("таблица хранилищ: поиск на месте после ухода, после перезагрузки — пусто", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=stor&slice=arch`);
  const find = main(page).getByPlaceholder(/Имя/).first();
  await find.fill("а");
  await rail(page, "Журнал");
  await rail(page, "Оборудование");
  await expect(find).toHaveValue("а");
  await openApp(`?again#node=${DOMAIN}&tab=stor&slice=arch`);
  await expect(find).toHaveValue("");
});

/** Строка «Продолжить» видна в разделах и после перезагрузки; нажать её. */
const resume = async (page: Page, text: string) => {
  const dock = page.locator(".dc-dock").filter({ hasText: text });
  for (const name of ["Журнал", "Права", "Экспорт", "Автоматизация", "Опции"]) {
    await rail(page, name);
    await expect(dock).toBeVisible();
  }
  await page.reload();
  await dock.getByRole("button", { name: "Продолжить" }).click();
};

test("мастер серверов ждёт в любом разделе и после перезагрузки", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Серверы…" }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("Адреса серверов").fill("10.30.0.13");
  await box.getByRole("button", { name: /^Закрыть/ }).click();
  await resume(page, "Добавление серверов");
  await expect(box.getByLabel("Адреса серверов")).toHaveValue("10.30.0.13");
});

test("новое правило ждёт в любом разделе и после перезагрузки", async ({ page, openApp }) => {
  await openApp();
  await rail(page, "Автоматизация");
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  const box = page.getByRole("dialog");
  await box.getByText("По расписанию", { exact: true }).first().click();
  await box.getByRole("button", { name: "Далее" }).click();
  await box.getByRole("button", { name: /^Закрыть/ }).click();
  await resume(page, "Новое правило");
  await expect(box).toBeVisible();
});

test("расписание: Ctrl+Z сразу после закраски мышью", async ({ page, openApp }) => {
  await openApp();
  await rail(page, "Автоматизация");
  await aside(page, "Расписания").click();
  await expect(title(page)).toContainText("Рабочие дни");
  const bar = page.locator(".sch-bar").nth(6);
  await bar.scrollIntoViewIfNeeded();
  const at = await bar.boundingBox();
  if (!at) throw new Error("Нет полосы воскресенья");
  const blocks = bar.locator(".sch-blk");
  const before = await blocks.count();
  const y = at.y + at.height / 2;
  await page.mouse.move(at.x + at.width * 0.4, y);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width * 0.6, y, { steps: 5 });
  await page.mouse.up();
  await expect(blocks).toHaveCount(before + 1);
  await page.keyboard.press("Control+z");
  await expect(blocks).toHaveCount(before);
  await page.keyboard.press("Control+Shift+z");
  await expect(blocks).toHaveCount(before + 1);
});
