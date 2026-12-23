import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const POS = id(30000082);
const CHANNEL = id(30000338);
const FOLDER = "C:\\AxxonSoft\\POS\\";

interface Unit {
  uid: string;
  name: string;
  version: string;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
const row = (page: Page, text: string) => page.locator(".pos-raw-ln", { hasText: text });
const more = (page: Page) => page.getByText("Дополнительно: разбор данных").click();

test("F242: файл парсера — два типа в окне, итог проверки под полем, с ошибкой сохранить можно", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CHANNEL}&tab=gen`);
  await more(page);
  const file = page.getByLabel("Файл парсера");
  await file.fill(`${FOLDER}pos_xml.txt`);
  await expect(page.getByText("Функций: 4. Начало чека: 2000. Конец чека: 2001.")).toBeVisible();
  await file.fill(`${FOLDER}none.txt`);
  await expect(page.getByText("Сервер не нашёл этот файл.")).toBeVisible();
  await file.fill(`${FOLDER}pos_kassa.prl`);
  await expect(page.getByText("Драйвер PosXml читает только парсер XML")).toBeVisible();
  await file.fill("C:\\AxxonSoft\\POS (черновики)\\pos_xml_no_end.txt");
  await expect(page.getByText("В парсере нет раздела EPILOG.")).toBeVisible();
  // С ошибкой — предупреждение, правка сохраняется
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect.poll(async () => (await read(stand.url, CHANNEL)).properties["parserFile"]).toContain("pos_xml_no_end");
});

test("F242: окно «Обзор…» — парсер XML, парсер POS и все файлы", async ({ page, openApp }) => {
  await openApp(`#node=${POS}&tab=gen`);
  await more(page);
  await page.getByLabel("Файл парсера").fill(`${FOLDER}pos_xml.txt`);
  await page.getByLabel("Файл парсера").locator("..").getByRole("button", { name: "Обзор…" }).click();
  const win = page.getByRole("dialog");
  await expect(win.getByText("pos_xml.txt", { exact: true })).toBeVisible();
  await expect(win.getByText("pos_kassa.prl")).toHaveCount(0);
  await win.getByLabel("Тип файла").selectOption({ label: "Парсер POS (*.prl)" });
  await expect(win.getByText("pos_kassa.prl")).toBeVisible();
  await expect(win.getByText("pos_xml.txt", { exact: true })).toHaveCount(0);
  await win.getByText("pos_kassa.prl").click();
  await win.getByRole("button", { name: "Выбрать файл" }).click();
  await expect(win).toHaveCount(0);
  await expect(page.getByLabel("Файл парсера")).toHaveValue(`${FOLDER}pos_kassa.prl`);
});

test("F241: строки после разбора — по черновику, без сохранения", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CHANNEL}&tab=gen`);
  await page.getByLabel("Кодировка").selectOption({ label: "UTF-8" });
  await more(page);
  await page.getByLabel("Файл парсера").fill(`${FOLDER}pos_xml.txt`);
  await page.getByRole("button", { name: "Титры", exact: true }).click();
  await expect(row(page, "ЧЕК 4512 КАССИР Иванова")).toBeVisible();
  await expect(page.getByText("Начало и конец чека задаёт парсер: функции 2000 и 2001.")).toBeVisible();
  await expect(page.getByText("Сервер пропустил 1 строку")).toBeVisible();
  await page.getByRole("radio", { name: "Как пришли" }).click();
  await expect(row(page, "<FunctionNumber>2000")).toBeVisible();
  expect((await read(stand.url, CHANNEL)).properties["parserFile"]).toBeUndefined();
});

test("F241: режим JSON — сервер не получил строк в этом формате", async ({ page, openApp }) => {
  await openApp(`#node=${POS}&tab=gen`);
  await more(page);
  await page.getByLabel("Обработка строк").selectOption({ label: "JSON" });
  await page.getByRole("button", { name: "Титры", exact: true }).click();
  await expect(page.getByText("Сервер не получил строк в формате JSON.")).toBeVisible();
});

test("F243: предел строк чека и запись в базу", async ({ page, openApp }) => {
  await openApp(`#node=${POS}&tab=overlay`);
  await expect(page.getByText("Сервер закроет чек, когда наберёт 2000 строк").filter({ visible: true })).toBeVisible();
});

test("F254: порты сервера источника и тип терминала у PosXml", async ({ page, openApp, stand }) => {
  await openApp(`#node=${POS}&tab=gen`);
  await page.getByLabel("Протокол").selectOption({ label: "RS-232" });
  const port = page.getByLabel("COM-порт");
  await port.click();
  await page.getByRole("option", { name: "COM3 — USB Serial Port" }).click();
  await expect(page.getByText("USB Serial Port")).toBeVisible();
  await port.fill("COM9");
  await expect(page.getByText("Сервер не видит этот порт.")).toBeVisible();
  await page.keyboard.press("Escape");
  await more(page);
  await page.getByLabel("Тип терминала").selectOption({ label: "XML PROTOCOL" });
  await expect(page.getByText("Чтобы принимать события Axxon PSIM")).toBeVisible();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect.poll(async () => (await read(stand.url, POS)).properties["comPort"]).toBe("COM9");
  expect((await read(stand.url, POS)).properties["terminalType"]).toBe("XML PROTOCOL");
});

test("F255: камера на другом сервере — предупреждение, камеру добавить можно", async ({ page, openApp, stand }) => {
  await openApp(`#node=${POS}&tab=overlay`);
  const add = page.getByRole("combobox", { name: "Добавить камеру" });
  await add.selectOption({ label: "Запасной вход" });
  await expect(page.getByRole("button", { name: "Запасной вход", exact: true })).toBeVisible();
  await expect(page.getByText("утилита MixForward")).toHaveCount(0);
  await add.selectOption({ label: "Упаковка" });
  await expect(page.getByText(/Камера «Упаковка» работает на сервере «.*Цех»/)).toBeVisible();
  await expect(page.getByText("утилита MixForward")).toBeVisible();
  await expect(page.getByText("сменить сервер источника на вкладке «Подключение»")).toBeVisible();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect
    .poll(async () => ((await read(stand.url, POS)).properties["overlays"] as unknown[] | undefined)?.length)
    .toBe(2);
});

test("F256: один источник удаляют из карточки и из меню; источник IP-сервера — нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CHANNEL}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await expect(page.getByRole("menuitem", { name: "Переименовать" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Удалить" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openApp(`#node=${POS}&tab=gen`);
  await page
    .getByRole("treeitem", { name: /POS Retalix/ })
    .first()
    .click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: /Удалить/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("button", { name: "Удалить", exact: true })).toBeDisabled();
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect.poll(async () => (await fetch(`${stand.url}/units/${POS}`)).status, { timeout: 30_000 }).toBe(404);
});

test("«Обзор…»: крестик закрывает окно, путь прежний, фокус при открытии — в поиске", async ({ page, openApp }) => {
  await openApp("#node=60000014-0000-4000-8000-000000000000");
  await page.locator("main").getByRole("button", { name: "Обзор…" }).click();
  const dialog = page.getByRole("dialog", { name: /Выбрать папку на сервере/ });
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#cardFoot")).toHaveCount(0);
});

test("F254: сервер без списка портов — порт вводят текстом", async ({ page, openApp }) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: { kind: string; actions?: { id: string }[] }[] };
    const server = body.items.find((k) => k.kind === "server");
    if (server?.actions) server.actions = server.actions.filter((a) => a.id !== "serialPorts.list");
    await route.fulfill({ response, json: body });
  });
  await openApp(`#node=${POS}&tab=gen`);
  await page.getByLabel("Протокол").selectOption({ label: "RS-232" });
  const port = page.getByLabel("COM-порт");
  await expect(port).toBeEditable();
  await expect(port).not.toHaveRole("combobox");
});

test("запрет на объект закрывает и поля, которые карточка рисует сама", async ({ page, openApp }) => {
  await page.route(`**/units/${POS}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { writable?: string[]; properties: object };
    await route.fulfill({ response, json: { ...body, writable: ["name", "protocol"] } });
  });
  await openApp(`#node=${POS}&tab=gen`);
  await page.getByLabel("Протокол").selectOption({ label: "RS-232" });
  await more(page);
  await expect(page.getByLabel("COM-порт")).not.toBeEditable();
  await expect(page.getByLabel("Тип терминала")).toBeDisabled();
  await expect(page.getByLabel("Файл парсера")).toBeDisabled();
});

test("F256: отметили и источник IP-сервера — окно называет, что не удалится, без слов о серверах", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CHANNEL}&tab=gen`);
  const tree = page.locator("#tree");
  await tree
    .getByRole("treeitem", { name: /Текстовый канал 2/ })
    .first()
    .click();
  await tree
    .getByRole("treeitem", { name: /POS Retalix/ })
    .first()
    .click({ modifiers: ["ControlOrMeta"] });
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить… (1)" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByText(/^Не удалится: «.*Текстовый канал 2»$/)).toBeVisible();
  await expect(ask.getByText("Серверы исключают из домена")).toHaveCount(0);
});

test("«Титры»: переключатель строк и деление на чеки ничего не сдвигают", async ({ page, openApp }) => {
  await openApp(`#node=${CHANNEL}&tab=gen`);
  await page.getByLabel("Кодировка").selectOption({ label: "UTF-8" });
  await more(page);
  await page.getByLabel("Файл парсера").fill(`${FOLDER}pos_xml.txt`);
  await page.getByRole("button", { name: "Титры", exact: true }).click();
  await expect(row(page, "ЧЕК 4512 КАССИР Иванова")).toBeVisible();
  // Список внизу страницы: короче он стать не должен, иначе страница прыгнет
  const list = page.locator(".pos-raw");
  await page.getByText("Выделить слово в строке").scrollIntoViewIfNeeded();
  const was = await list.boundingBox();
  for (const name of ["Как пришли", "После разбора"]) {
    await page.getByRole("radio", { name }).click();
    expect(await list.boundingBox()).toEqual(was);
  }
  await openApp(`#node=${POS}&tab=overlay`);
  const split = page.getByLabel("Как делить строки на чеки");
  await expect(page.getByText("Сервер закроет чек, когда наберёт").filter({ visible: true })).toBeVisible();
  const flags = page.locator(".pos-chks");
  await split.scrollIntoViewIfNeeded();
  const at = await flags.boundingBox();
  for (const index of [1, 0]) {
    await split.selectOption({ index });
    expect(await flags.boundingBox()).toEqual(at);
  }
});

test("правка нескольких источников: подписи карточки, полей RS-232 у TCP нет, план применяется", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CHANNEL}&tab=gen`);
  const tree = page.locator("#tree");
  await tree
    .getByRole("treeitem", { name: /Текстовый канал 2/ })
    .first()
    .click();
  await tree
    .getByRole("treeitem", { name: /POS Retalix/ })
    .first()
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(page.getByLabel("Кодировка")).toBeVisible();
  // Оба источника на TCP: скорость порта сервер у них отклонил бы
  await expect(page.getByLabel("Скорость, бит/с")).toHaveCount(0);
  for (const raw of ["baudRate", "encoding", "ignoreCase"])
    await expect(page.getByText(raw, { exact: true })).toHaveCount(0);
  await page.getByLabel("Кодировка").selectOption({ label: "UTF-8" });
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Кодировка: UTF-8");
  await dialog.getByRole("button", { name: "Применить (2)" }).click();
  await expect.poll(async () => (await read(stand.url, POS)).properties["encoding"]).toBe("utf8");
  expect((await read(stand.url, CHANNEL)).properties["encoding"]).toBe("utf8");
});

test("поиск в шапке: пока запрос не ушёл, список говорит «Ищем…»; Enter оставляет найденное в дереве", async ({
  page,
  openApp,
}) => {
  await page.clock.install();
  await openApp();
  const search = page.getByRole("combobox", { name: "Поиск" });
  await search.click();
  // Часы стоят: запрос уходит только через 0,25 с после последней буквы
  await page.clock.pauseAt(Date.now() + 60_000);
  await search.pressSequentially("Текстовый канал");
  const list = page.getByRole("listbox");
  await expect(list.getByText("Ищем…")).toBeVisible();
  await expect(list.getByText("Разделы", { exact: true })).toHaveCount(0);
  await page.clock.runFor(300);
  await page.clock.resume();
  await expect(list.getByText("В дереве: 2")).toBeVisible();
  const found = page.locator("#tree").getByRole("treeitem", { name: /Текстовый канал 1/ });
  await expect(found).toBeVisible();
  // Enter — остаться в дереве: найденное не пропадает, ассистент не открывается
  await search.press("Enter");
  await expect(search).toHaveValue("Текстовый канал");
  await expect(found).toBeVisible();
  await expect(page.getByText("Ассистент · проверить по разделу")).toHaveCount(0);
});

test("правка нескольких источников на RS-232: скорость порта есть и применяется; на TCP — причина в «Скрыто»", async ({
  page,
  openApp,
  stand,
}) => {
  // openApp загружает набор заново: правка — после, затем страница заново
  await openApp(`#node=${CHANNEL}&tab=gen`);
  for (const uid of [POS, CHANNEL]) {
    const { version } = await read(stand.url, uid);
    const r = await fetch(`${stand.url}/units/${uid}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "If-Match": version },
      body: JSON.stringify({ properties: { protocol: "rs232", comPort: "COM1", baudRate: 9600 } }),
    });
    expect(r.ok).toBe(true);
  }
  await page.reload();
  const tree = page.locator("#tree");
  await tree
    .getByRole("treeitem", { name: /Текстовый канал 2/ })
    .first()
    .click();
  await tree
    .getByRole("treeitem", { name: /POS Retalix/ })
    .first()
    .click({ modifiers: ["ControlOrMeta"] });
  await page.getByLabel("Скорость, бит/с").selectOption({ label: "19200" });
  // Протокол TCP в той же правке: скорость у TCP не действует — поля нет, причина названа
  await page.getByLabel("Протокол").selectOption({ label: "TCP" });
  await expect(page.getByLabel("Скорость, бит/с")).toHaveCount(0);
  await expect(page.getByText(/«Скорость, бит\/с».* — только при протоколе RS-232/)).toBeVisible();
  await page.getByLabel("Протокол").selectOption({ index: 0 });
  await expect(page.getByLabel("Скорость, бит/с")).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Скорость, бит/с: 19200");
  await dialog.getByRole("button", { name: "Применить (2)" }).click();
  await expect.poll(async () => (await read(stand.url, POS)).properties["baudRate"]).toBe(19200);
  expect((await read(stand.url, CHANNEL)).properties["baudRate"]).toBe(19200);
});
