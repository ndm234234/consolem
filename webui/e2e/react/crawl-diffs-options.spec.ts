import type { Page } from "@playwright/test";
import { applyOptions } from "../options-plan.ts";
import { expect, test } from "../stand.ts";

// Опции и экспорт: расхождения со старой консолью, которые нашёл обходчик двух консолей
test.use({ ui: "new" });

test("опции: «Выбрать домен» открывает список доменов в рельсе", async ({ page, openApp }) => {
  await openApp("#opt=ntp");
  await page.getByRole("button", { name: "Выбрать домен" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitemradio", { name: /Все домены/ })).toBeVisible();
  await menu.getByRole("menuitemradio", { name: /Домен 2/ }).click();
  await expect(page.locator("#domainBtn")).toContainText("Домен 2");
});

test("опции: число вне предела остаётся в поле, сообщение с единицей и без пробела в числе", async ({
  page,
  openApp,
}) => {
  await openApp("#opt=ntp");
  await turnOnSync(page);
  const every = page.getByLabel("Синхронизировать каждые");
  await every.fill("99999");
  await every.press("Tab");
  await expect(page.getByText("Синхронизировать каждые: от 15 до 10080 мин")).toBeVisible();
  await expect(every).toHaveValue("99999");
});

/** Поля синхронизации закрыты, пока она выключена (F352). */
const turnOnSync = async (page: Page) => {
  for (const box of await page.getByRole("switch", { name: "Синхронизировать время серверов" }).all())
    if ((await box.getAttribute("aria-checked")) === "false") await box.click();
};

test("опции: время PTZ вне предела — «Ввести число от 1 с до 96 ч.»", async ({ page, openApp }) => {
  await openApp("#opt=ptz");
  const idle = page.getByLabel("Отдать управление через");
  await idle.fill("-5");
  await idle.press("Tab");
  await expect(page.getByText("Ввести число от 1 с до 96 ч.")).toBeVisible();
  await expect(idle).toHaveValue("-5");
});

test("опции: 0 у метаданных снимает срок, предел — «от 0»", async ({ page, openApp, stand }) => {
  const days = async () =>
    (
      (await (await fetch(`${stand.url}/units?kind=domain`)).json()) as {
        items: { properties: { keep?: { metaDays?: number } } }[];
      }
    ).items.map((d) => d.properties.keep?.metaDays);
  await openApp("#opt=keep");
  const meta = page.getByLabel("Хранить метаданные");
  await meta.fill("5000");
  await meta.press("Tab");
  await expect(page.getByText("Хранить метаданные: от 0 до 1000 дн")).toBeVisible();
  await meta.fill("0");
  await meta.press("Tab");
  await applyOptions(page);
  await expect.poll(async () => (await days()).filter((d) => d === 0).length).toBeGreaterThan(1);
});

test("шаблон экспорта: «Увеличить» — «Домен · Книжная», «Изменений нет.»; число и порядок границ — разные сообщения", async ({
  page,
  openApp,
}) => {
  await openApp("#opt=export");
  const size = page.getByLabel("Размер", { exact: true });
  await size.fill("99");
  await size.press("Tab");
  await expect(page.getByText("Ввести число от 6 до 36")).toBeVisible();
  await expect(size).toHaveValue("99");
  const left = page.getByRole("spinbutton", { name: "Слева, %" });
  await left.fill("99");
  await left.press("Tab");
  await expect(page.getByText("Левая граница должна быть меньше правой, а верхняя — меньше нижней.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Увеличить/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Домен 1 · Книжная")).toBeVisible();
  await expect(dialog.getByText("Изменений нет.")).toBeVisible();
  // Как в старой: крестик в шапке закрывает окно
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).first().click();
  await expect(dialog).toBeHidden();
});

test("безопасность: адреса клиентов уходят диапазонами контракта, негодные — подсказка", async ({
  page,
  openApp,
  stand,
}) => {
  const allow = async () =>
    ((await (await fetch(`${stand.url}/access/policy`)).json()) as { clientIpAllow: unknown[] }).clientIpAllow;
  await openApp("#opt=sec");
  const ips = page.getByLabel("Разрешённые адреса клиентов");
  await expect(ips).toHaveValue("");
  await ips.fill("Проверка 1");
  await ips.press("Tab");
  await expect(page.getByText(/Ввести адреса через запятую, с префиксом/).last()).toBeVisible();
  await expect(ips).toHaveValue("Проверка 1");
  expect(await allow()).toEqual([]);
  await ips.fill("10.0.0.0/8, 192.168.1.5");
  await ips.press("Tab");
  await applyOptions(page);
  await expect.poll(allow).toEqual([
    { address: "10.0.0.0", prefix: 8 },
    { address: "192.168.1.5", prefix: 32 },
  ]);
  await expect(ips).toHaveValue("10.0.0.0/8, 192.168.1.5");
});

test("обучение: вся тема считает шаги по теме и начинает с того же места, что старая", async ({ page, openApp }) => {
  await openApp("?demo&tour=wizards&all&play");
  const panel = page.locator("#tourPanel");
  await expect(panel).toContainText(/Шаг 1 из \d{2}/);
  await expect(page.locator("#main .tab.on")).toHaveText("Общие");
  await expect(panel).toContainText("Шаг 2 из", { timeout: 15_000 });
  await expect(page.locator("[role=dialog]").filter({ hasText: "Добавить серверы" })).toBeVisible();
});

test("экспорт: дни недели в календаре с большой буквы", async ({ page, openApp }) => {
  await openApp();
  await page.locator("#rail").getByText("Экспорт", { exact: true }).click();
  await page.getByRole("button", { name: "Выбрать дату" }).first().click();
  await expect(page.getByText("Пн", { exact: true })).toBeVisible();
});
