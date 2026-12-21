import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const RECORDER = id(30000046);
const BOARD = id(30000320);

interface Unit {
  uid: string;
  kind: string;
  name: string;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
const kids = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units?parentId=${uid}&limit=100`)).json()) as { items: Unit[] }).items;

async function apply(page: Page) {
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
}

test("регистратор открыт в дереве, в «Оборудовании»", async ({ page, openApp }) => {
  await openApp(`#node=${RECORDER}&tab=gen`);
  await expect(page.getByRole("treeitem", { name: /Dahua NVR/ }).first()).toBeVisible();
});

test("регистратор, «Каналы»: выключить отмеченную камеру", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=chan`);
  const video = page.getByRole("region", { name: "Видеоканалы" });
  await video.getByLabel("Имя или номер канала…").fill("Коридор 1");
  await expect(video.getByRole("row")).toHaveCount(2);
  await video.getByLabel("Отметить: Коридор 1").check();
  await video.getByRole("button", { name: "Выключить" }).click();
  await apply(page);
  await expect
    .poll(async () => (await kids(stand.url, RECORDER)).find((u) => u.name === "Коридор 1")?.properties["enabled"])
    .toBe(false);
});

test("регистратор, «Каналы»: новый вход", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=chan`);
  const inputs = page.getByRole("region", { name: "Входы" });
  await inputs.getByRole("button", { name: "Добавить вход" }).click();
  await inputs.getByRole("button", { name: "Добавить вход" }).click();
  await inputs.getByRole("button", { name: "Убрать из черновика" }).last().click();
  await inputs.getByLabel("Сброс тревоги, с Вход 1").fill("15");
  await apply(page);
  await expect
    .poll(async () => (await kids(stand.url, RECORDER)).filter((u) => u.kind === "sensor"))
    .toMatchObject([{ name: "Вход 1", properties: { alarmResetSec: 15 } }]);
});

test("регистратор, «Архив»: режим сразу всем камерам", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=rec`);
  await page.getByLabel("Режим", { exact: true }).selectOption({ label: "Всегда" });
  await apply(page);
  await expect
    .poll(async () => {
      const cameras = (await kids(stand.url, RECORDER)).filter((u) => u.kind === "camera");
      return [cameras.length, ...new Set(cameras.map((c) => c.properties["recordMode"]))];
    })
    .toEqual([10, "always"]);
});

test("регистратор, «Архив»: по расписанию — с расписанием", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=rec`);
  await page.getByLabel("Режим", { exact: true }).selectOption({ label: "По расписанию" });
  await expect(page.getByLabel("Расписание записи")).not.toHaveValue("");
  await apply(page);
  await expect
    .poll(async () => {
      const cameras = (await kids(stand.url, RECORDER)).filter((u) => u.kind === "camera");
      return cameras.every((c) => c.properties["recordMode"] === "sched" && c.properties["recordScheduleId"]);
    })
    .toBe(true);
});

test("регистратор: «Отправлять настройки устройству» спрашивает и пишет", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=gen`);
  await page.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  const question = page.getByRole("dialog");
  await expect(question.getByText("во все его камеры (10)")).toBeVisible();
  await question.getByRole("button", { name: "Включить" }).click();
  await apply(page);
  await expect.poll(async () => (await read(stand.url, RECORDER)).properties["streamsMode"]).toBe("console");
});

test("регистратор: замена устройства", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=gen`);
  await expect(page.getByText("Каналы, камеры и архив останутся.")).toBeVisible();
  const address = page.getByLabel("IP-адрес");
  await address.fill("0.0.0.0");
  await expect(page.getByText("Адрес 0.0.0.0 и :: не подходят.")).toBeVisible();
  await address.fill("192.168.1.101");
  await page.getByLabel("Модель", { exact: true }).fill("NVR5232");
  await page.keyboard.press("Tab");
  await expect(address).toHaveValue("192.168.1.101");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog")).toContainText("«Отменить» после применения нет");
  await expect(page.getByRole("dialog")).not.toContainText("можно нажать «Отменить»");
  await page.keyboard.press("Escape");
  await apply(page);
  await expect.poll(async () => (await read(stand.url, RECORDER)).properties["ip"]).toBe("192.168.1.101");
  await expect.poll(async () => (await read(stand.url, RECORDER)).properties["model"]).toBe("NVR5232");
});

test("плата ввода-вывода: допуск канала", async ({ page, openApp, stand }) => {
  await openApp(`#node=${BOARD}&tab=iob`);
  const from = page.getByLabel("Температура, °C, от · Серверная");
  const to = page.getByLabel("Температура, °C, до · Серверная");
  await from.fill("30");
  await expect(page.getByText("Ввести оба числа")).toBeVisible();
  await to.fill("20");
  await expect(page.getByText("Первое число больше второго.")).toBeVisible();
  await to.fill("35");
  await expect(page.getByText("Первое число больше второго.")).toBeHidden();
  await apply(page);
  await expect
    .poll(async () => (await read(stand.url, BOARD)).properties["channelRanges"])
    .toEqual(expect.arrayContaining([{ channel: 2, temperature: { min: 30, max: 35 } }]));
});

test("канал выключает свои входы и выходы", async ({ page, openApp, stand }) => {
  const channel = id(30000052);
  await openApp(`#node=${channel}&tab=gen`);
  await page.getByRole("switch", { name: "Включён" }).click();
  await apply(page);
  await expect
    .poll(async () => {
      const inside = await kids(stand.url, channel);
      return [inside.length > 0, inside.every((u) => u.properties["enabled"] === false)];
    })
    .toEqual([true, true]);
});

test("динамик: файл в списке", async ({ page, openApp, stand }) => {
  const speaker = id(30000028);
  await openApp(`#node=${speaker}&tab=gen`);
  await page.getByRole("button", { name: "Добавить файл" }).click();
  await page.getByLabel("Путь к файлу на сервере").fill("/sounds/gong.wav");
  await page.getByLabel("Путь к файлу на сервере").press("Enter");
  await apply(page);
  await expect
    .poll(async () => JSON.stringify((await read(stand.url, speaker)).properties))
    .toContain("/sounds/gong.wav");
});

test("пульт: другая кнопка действия", async ({ page, openApp, stand }) => {
  const pad = id(30000328);
  await openApp(`#node=${pad}&tab=btn`);
  await page
    .getByRole("row", { name: /K2/ })
    .getByRole("button", { name: /Назначить|Изменить/ })
    .click();
  await page.getByLabel("Или выбрать из списка").selectOption("7");
  await apply(page);
  await expect
    .poll(async () => (await read(stand.url, pad)).properties["bindings"])
    .toMatchObject({ laynext: "7", layprev: "K1" });
});

test("касса: титры", async ({ page, openApp, stand }) => {
  const pos = id(30000082);
  await openApp(`#node=${pos}&tab=overlay`);
  await page.getByLabel("Высота текста, % кадра").fill("5");
  await page.getByLabel("Высота текста, % кадра").press("Enter");
  await apply(page);
  await expect.poll(async () => (await read(stand.url, pos)).properties["overlayFontHeight"]).toBe(0.05);
});

test("СКУД: подобъекты контроллера", async ({ page, openApp }) => {
  await openApp(`#node=${id(30000083)}&tab=kids`);
  await expect(page.getByText("датчики, замки, шлейфы")).toBeVisible();
});

test("над карточкой — плашка сбоя", async ({ page, openApp }) => {
  await openApp(`#node=${id(30000071)}&tab=gen`);
  await expect(page.getByText("Нет сигнала: Внутренняя ошибка драйвера.")).toBeVisible();
});

test("регистратор: «По движению» — с детекторами", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=rec`);
  await page.getByLabel("Режим", { exact: true }).selectOption({ label: "По движению" });
  await apply(page);
  await expect
    .poll(
      async () => {
        const cameras = (await kids(stand.url, RECORDER)).filter((u) => u.kind === "camera");
        const inside = await Promise.all(cameras.map((c) => kids(stand.url, c.uid)));
        return inside.filter((all) => all.some((u) => u.properties["detectorKind"] === "motion")).length;
      },
      { timeout: 20_000 },
    )
    .toBe(10);
});

test("регистратор: новый вход с числом вне пределов остаётся", async ({ page, openApp, stand }) => {
  await openApp(`#node=${RECORDER}&tab=chan`);
  const inputs = page.getByRole("region", { name: "Входы" });
  await inputs.getByRole("button", { name: "Добавить вход" }).click();
  await inputs.getByLabel("Сброс тревоги, с Вход 1").fill("999999");
  await apply(page);
  await expect
    .poll(async () => (await kids(stand.url, RECORDER)).filter((u) => u.kind === "sensor"))
    .toMatchObject([{ name: "Вход 1", properties: { alarmResetSec: 0 } }]);
});

test("реле: окно нового правила", async ({ page, openApp }) => {
  await openApp(`#node=${id(30000031)}`);
  await page.getByRole("button", { name: /Создать правило с этим реле/ }).click();
  const dialog = page.getByRole("dialog", { name: "Новое правило" });
  await expect(dialog).toContainText("действие «Реле · Реле замка · выход 1 · импульс 1000 мс» добавлено как 1-е");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "Создать правило" }).click();
  await expect(page.locator("main").getByRole("textbox", { name: "Название" })).toBeVisible();
});

test("новое правило из карточки: незаконченное ждёт внизу, второе сначала спрашивает", async ({ page, openApp }) => {
  const dialog = page.getByRole("dialog", { name: "Новое правило" });
  const dock = page.getByRole("status").filter({ hasText: "Новое правило" });
  const from = async (hash: string) => {
    await openApp(hash);
    await page.getByRole("button", { name: /Создать правило с этим реле/ }).click();
  };
  await from(`#node=${id(30000031)}`);
  await dialog.getByRole("radio", { name: /По расписанию/ }).check();
  await dialog.getByRole("button", { name: /^Закрыть/ }).click();
  await expect(dock).toContainText("По расписанию");

  await from(`?more#node=${id(30000032)}`);
  const ask = page.getByRole("dialog", { name: "Есть незавершённое создание" });
  await expect(ask).toContainText("Новое правило: По расписанию");
  await ask.getByRole("button", { name: "Оставить" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(dock).toContainText("По расписанию");

  await from(`?again#node=${id(30000032)}`);
  await ask.getByRole("button", { name: "Начать заново" }).click();
  await expect(dialog.getByRole("radio", { name: /По событию/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("button", { name: "Не создавать" }).click();
  await expect(dock).toHaveCount(0);
});

test("датчик: время сброса вне пределов — ошибка вместо подсказки, черновика нет", async ({ page, openApp }) => {
  await openApp(`#node=${id(30000015)}`);
  const field = page.getByRole("main").getByLabel(/Время сброса тревоги/);
  await field.fill("999999");
  await expect(page.getByRole("main").getByText("Ввести число от 0 до 100.")).toBeVisible();
  await expect(page.getByRole("main").getByText(/^Через это время после тревоги/)).toHaveCount(0);
  // Неверное число в черновик не идёт
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  await field.fill("30");
  await expect(page.getByRole("main").getByText(/^Через это время после тревоги/)).toBeVisible();
});

test("смена языка — уведомление на новом языке", async ({ page, openApp }) => {
  await openApp();
  await page.locator("#ubtn").click();
  await page.getByLabel("Язык").selectOption("en");
  await expect(page.getByText("Language: English")).toBeVisible();
});

// Сайт обновили, пока вкладка открыта: у словаря новое имя, прежнего файла нет
test("словаря нет — язык и экран прежние, консоль предлагает обновить страницу", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("treeitem").first().waitFor();
  await page.route(/\/en-[^/]*\.json$/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.locator("#ubtn").click();
  await page.getByLabel("Язык").selectOption("en");
  await expect(page.getByText("Не удалось загрузить язык.")).toBeVisible();
  await expect(page.getByLabel("Язык")).toHaveValue("ru");
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  // После обновления файл есть
  await page.unroute(/\/en-[^/]*\.json$/);
  await page.getByRole("button", { name: "Обновить страницу" }).click();
  await page.getByRole("treeitem").first().waitFor();
  await page.locator("#ubtn").click();
  await page.getByLabel("Язык").selectOption("en");
  await expect(page.getByText("Language: English")).toBeVisible();
});

test("«Опции»: словаря нет — язык прежний", async ({ page, openApp }) => {
  await openApp("#opt=region");
  await page.route(/\/en-[^/]*\.json$/, (route) => route.fulfill({ status: 404, body: "" }));
  const field = page.getByRole("main").locator("select", { has: page.locator('option[value="en"]') });
  await field.selectOption("en");
  await expect(page.getByText("Не удалось загрузить язык.")).toBeVisible();
  await expect(field).toHaveValue("ru");
  await page.unroute(/\/en-[^/]*\.json$/);
  await field.selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("запомненный язык не загрузился при запуске — консоль на русском", async ({ page, openApp }) => {
  await page.route(/\/en-[^/]*\.json$/, (route) => route.fulfill({ status: 404, body: "" }));
  await openApp("?lang=en");
  await expect(page.getByRole("tab", { name: "Оборудование" }).first()).toBeVisible();
});
