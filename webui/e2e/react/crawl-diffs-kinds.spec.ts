import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Виды устройств (динамик, шлюз, IP-сервер, контроллер): расхождения со старой консолью, которые нашёл обходчик двух консолей
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const SPEAKER = id(30000028);
const GATEWAY = id(30000339);
const NVR = id(30000046);
const CONTROLLER = id(30000294);
const SENSOR = id(30000015);
const STORE_DOOR = id(30000323);
const STORE_CHANNEL = id(30000321);
const POS = id(30000082);
const KEYPAD = id(30000328);
const planRows = async (page: Page) => {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  return page.getByRole("dialog").getByRole("row");
};

test("план: имя — после правок объекта, как в старой", async ({ page, openApp }) => {
  await openApp(`#node=${SENSOR}&tab=gen`);
  const main = page.locator("main");
  await main.getByLabel("Имя", { exact: true }).fill("Икс");
  await main.getByRole("switch").first().click();
  const rows = await planRows(page);
  await expect(rows.nth(1)).toContainText("Включено");
  await expect(rows.nth(2)).toContainText("Имя");
});

test("вход канала: канал выключается вслед за последним входом — строка в плане входа", async ({ page, openApp }) => {
  await openApp(`#node=${STORE_DOOR}&tab=gen`);
  await page.locator("main").getByRole("switch").first().click();
  await expect(page.getByText(/Канал «Склад» останется без включённых входов и выходов/)).toBeVisible();
  const rows = await planRows(page);
  await expect(rows.nth(2)).toContainText("«Склад»: Включено");
  await expect(rows.nth(2)).toContainText("Вслед за входом или выходом");
});

test("вход выключили раньше, чем прочитаны соседи: канал выключается, когда они пришли", async ({ page, openApp }) => {
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(
    (url) => url.pathname.endsWith("/units") && url.searchParams.get("parentId") === STORE_CHANNEL,
    async (route) => {
      await held;
      await route.continue();
    },
  );
  await openApp(`#node=${STORE_DOOR}&tab=gen`);
  const toast = page.getByText(/Канал «Склад» останется без включённых входов и выходов/);
  await page.locator("main").getByRole("switch").first().click();
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  await expect(toast).toHaveCount(0);
  release();
  await expect(toast).toBeVisible();
  const rows = await planRows(page);
  await expect(rows.nth(2)).toContainText("«Склад»: Включено");
});

test("касса: протокол RS-232 — одна строка «Приём данных»", async ({ page, openApp }) => {
  await openApp(`#node=${POS}&tab=gen`);
  await page.locator("main").getByLabel("Протокол").selectOption({ label: "RS-232" });
  const rows = await planRows(page);
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("RS-232, COM1, 9600");
});

test("пульт: кнопка уже занята — отказ словами действия", async ({ page, openApp }) => {
  await openApp(`#node=${KEYPAD}&tab=btn`);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Изменить", exact: true }).first().click();
  await main.getByRole("button", { name: "K1", exact: true }).first().click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(
    page.getByText(
      "Сервер не примет правку — «Предыдущая раскладка»: Кнопка K1 уже у действия «Выбрать камеру по номеру».",
    ),
  ).toBeVisible();
});

test("IP-сервер: режим настроек в плане — «Отправлять настройки устройству», широта с шестью знаками", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${NVR}&tab=gen`);
  const main = page.locator("main");
  await expect(main.getByLabel("Широта")).toHaveValue("55.751800");
  await main.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Включить", exact: true }).click();
  const rows = await planRows(page);
  await expect(rows.nth(1)).toContainText("Отправлять настройки устройству");
  await expect(rows.nth(1)).toContainText("включено");
});

test("динамик: громкость вне пределов и пустая в черновик не идут", async ({ page, openApp }) => {
  await openApp(`#node=${SPEAKER}&tab=gen`);
  const main = page.locator("main");
  const volume = main.getByLabel("Громкость").first();
  for (const v of ["150", ""]) {
    await volume.fill(v);
    await volume.press("Tab");
    await expect(main.getByText("Ввести число от 0 до 100.")).toBeVisible();
    await expect(main.getByText(/Не применено/)).toHaveCount(0);
  }
});

test("шлюз: поиск по найденным без совпадений — «Ничего не найдено»", async ({ page, openApp }) => {
  await openApp(`#node=${GATEWAY}&tab=gen`);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Найти устройства" }).click();
  await expect(main.getByText("Beward")).toBeVisible();
  await main.getByPlaceholder(/Поиск/).first().fill("нет такого");
  await expect(main.getByText("Показано 0 из 4")).toBeVisible();
  await expect(main.getByText("Ничего не найдено")).toBeVisible();
});

test("IP-сервер: удаление называет камеры без родителя и правила", async ({ page, openApp }) => {
  await openApp(`#node=${NVR}&tab=gen`);
  await page.locator("main").getByRole("button", { name: /^Ещё/ }).first().click();
  await page.getByRole("menuitem", { name: /^Удалить/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("IP-сервер «Dahua NVR» — его камеры останутся без родителя");
  await expect(dialog).toContainText("«Охрана входа ночью»");
});

test("контроллер, «Применить к другим»: расположение — полный путь папки", async ({ page, openApp }) => {
  await openApp(`#node=${CONTROLLER}&tab=gen`);
  await page
    .locator("main")
    .getByRole("button", { name: /^Применить к другим/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toContainText("Офис на Тверской / Главное здание / Входная группа");
});

test("ACFA: путь над карточкой — «Без папки», когда убрали из последней папки; через добавленную папку", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${id(30000083)}&tab=gen`);
  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await expect(path).toContainText("Инженерные системы");
  await page.getByRole("button", { name: "Убрать", exact: true }).first().click();
  await expect(path).toContainText("Без папки");
  await page.locator("main select.lst-add").first().selectOption({ label: "Периметр — все площадки" });
  await expect(path).toContainText("Периметр — все площадки");
  await expect(path).not.toContainText("Без папки");
});

test("«Все параметры» реле: имя только для просмотра, без команд и состояния, как в старой", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${id(30000088)}&tab=gen`);
  const main = page.locator("main");
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByText("Все параметры", { exact: true }).click();
  await expect(main.getByText("Имя меняют в настройке")).toBeVisible();
  await expect(main.getByLabel("Имя", { exact: true })).toBeDisabled();
  await expect(main.getByText("Команды", { exact: true })).toHaveCount(0);
  await expect(main.getByText(/^Вид:/)).toHaveCount(0);
});

test("том: новое место — новое имя тома в черновике, как в старой", async ({ page, openApp }) => {
  await openApp(`#node=${id(60000014)}`);
  await page.locator("main").getByText("Всё свободное").click();
  await expect(page.getByText(/Не применено: 1 изменение — Имя/)).toBeVisible();
  const rows = await planRows(page);
  await expect(rows.filter({ hasText: "F:\\Axxon\\Склад.afs" })).toHaveCount(1);
});

test("пульт по ссылке: «Папки» и группа «Службы» со службами серверов, как в старой", async ({ page, openApp }) => {
  await openApp(`#node=${KEYPAD}&tab=gen`);
  const tree = page.getByRole("tree");
  await expect(tree.getByRole("treeitem", { name: /Пульт — пост охраны 1/ })).toBeVisible();
  await expect(tree.getByRole("treeitem", { name: /Шлюз вызывных панелей — проходная/ })).toBeVisible();
  await expect(tree.getByRole("treeitem", { name: /^Службы/ }).first()).toHaveAttribute("aria-expanded", "true");
  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await path.getByText("Домен 1", { exact: true }).click();
  await expect(page.getByRole("main").locator(".tabs .tab.on")).toHaveText("Папки");
});
