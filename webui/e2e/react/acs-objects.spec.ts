import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 175: объекты СКУД — зоны, права, ссылки в шаблоне, таблица, камеры (пункты C35, F247, F248, F250, G1)
test.use({ ui: "new" });

const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const DOMAIN = id(10000001);
const ROOT = id(30000083);
const FLOOR = id(30000290);
const DOOR = id(30000291);
const CTRL_ID = id(30000290);
const READER_IN = id(30000292);
const ZONE = id(30000325);
const CAM1 = id(30000048);

interface Unit {
  uid: string;
  kind: string;
  name: string;
  parentId: string | null;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
const list = async (url: string, query: string) =>
  ((await (await fetch(`${url}/units?limit=1000&${query}`)).json()) as { items: Unit[] }).items;
const post = (url: string, path: string, body: object) =>
  fetch(`${url}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
/** Момент, который камера записала: у учебной записи есть пропуски, а 90 с до конца отрезка вмещают и 3 с до события. */
const recorded = async (url: string, uid: string) => {
  const from = new Date(Date.now() - 5 * 3_600_000).toISOString();
  const { items } = (await (await fetch(`${url}/units/${uid}/timeline?from=${from}`)).json()) as {
    items: { start: string; end: string }[];
  };
  // Часы стенда бывают впереди: их двигал сценарий того же воркера
  const spans = items.map((s) => ({ from: Date.parse(s.start), to: Math.min(Date.parse(s.end), Date.now()) }));
  return Math.max(...spans.filter((s) => s.to - s.from >= 180_000).map((s) => s.to)) - 90_000;
};
const apply = async (page: Page) => {
  await page
    .getByRole("button", { name: /Показать (план|все правки)/ })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
};

test("C35: зона со считывателями — мастер, список считывателей той же системы, объект на сервере", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${FLOOR}&tab=kids`);
  await page.getByRole("button", { name: "Добавить единицу" }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("button", { name: /^Зона/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Имя", { exact: true }).fill("Зона проходной");
  await expect(wizard.getByText("Не выбрано")).toBeVisible();
  await wizard.getByRole("button", { name: "Выбрать…" }).click();
  const pick = page.getByRole("dialog", { name: "Считыватели" });
  await expect(pick.getByText("Считыватель серверной", { exact: true })).toBeVisible();
  await expect(pick.getByText("Датчик открытия ворот склада")).toHaveCount(0);
  await pick.getByRole("checkbox", { name: "Считыватель серверной" }).check();
  await pick.getByRole("button", { name: "Выбрать (1)" }).click();
  await wizard.getByRole("button", { name: /^Добавить$/ }).click();
  await expect
    .poll(async () => (await list(stand.url, "kind=acfa_zone")).map((u) => u.name))
    .toContain("Зона проходной");
  const zone = (await list(stand.url, "kind=acfa_zone")).find((u) => u.name === "Зона проходной");
  expect(zone?.properties["readers"]).toEqual([READER_IN]);
});

test("F247: пусконаладчик не добавляет единицу СКУД, карточка называет право", async ({ page, openApp, stand }) => {
  await openApp(`#node=${FLOOR}&tab=kids`);
  await expect(page.getByRole("button", { name: "Добавить единицу" })).toBeVisible();
  await post(stand.url, "/test/act-as", { login: "commissioning" });
  await page.reload();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("button", { name: "Добавить единицу" })).toHaveCount(0);
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${ZONE}&tab=gen`);
  await page.reload();
  await expect(page.getByRole("note").filter({ hasText: "уровень доступа к СКУД" })).toBeVisible();
});

test("F248: у двери — считыватели входа и выхода списком из той же системы", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOOR}&tab=gen`);
  const select = page.getByLabel("Считыватель выхода", { exact: true });
  await expect(select.locator("option")).toHaveText([
    "Не выбран",
    "Считыватель выхода серверной",
    "Считыватель серверной",
  ]);
  // Подвал и план называют настройку и объекты словами шаблона, а не ключом и кодом
  await select.selectOption({ label: "Не выбран" });
  await expect(page.locator("#cardFoot")).toContainText("Считыватель выхода");
  await expect(page.locator("#cardFoot")).not.toContainText("readerOut");
  await page
    .getByRole("button", { name: /Показать (план|все правки)/ })
    .first()
    .click();
  const row = page.getByRole("dialog").getByRole("row", { name: /Считыватель выхода/ });
  await expect(row).toContainText("Считыватель выхода серверной");
  await expect(row).toContainText("Не выбран");
  await expect(row).not.toContainText("readerOut");
  await expect(row).not.toContainText("30000350");
  await page.keyboard.press("Escape");
  await select.selectOption({ label: "Считыватель серверной" });
  await apply(page);
  await expect
    .poll(async () => ((await read(stand.url, DOOR)).properties["properties"] as Record<string, unknown>)["readerOut"])
    .toBe(READER_IN);
});

test("F248: контроллер — порт, имя пользователя и пароль", async ({ page, openApp, stand }) => {
  await openApp(`#node=${ROOT}&tab=gen`);
  await expect(page.getByLabel("Порт", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Имя пользователя", { exact: true })).toBeVisible();
  await page.getByLabel("Порт", { exact: true }).fill("4443");
  await apply(page);
  await expect.poll(async () => (await read(stand.url, ROOT)).properties["port"]).toBe(4443);
});

test("F250: вкладка «Устройства» домена — переключатель, фильтр, связь с камерами через план", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  await page.getByRole("radio", { name: /^СКУД · \d+$/ }).click();
  const table = page.getByRole("table");
  const find = page.getByPlaceholder(/Название, адрес/);
  await find.fill("Дверь серверной");
  await expect(table.getByRole("row", { name: /Дверь серверной/ })).toContainText("Коридор 1 +1");
  await expect(
    table.getByRole("row", { name: /Дверь серверной/ }).locator("td[data-tip*='Коридор 2']"),
  ).toHaveAttribute("data-tip", "Коридор 1, Коридор 2");
  await find.fill("");
  // Воронка в поле поиска: «Камеры — нет» оставляет объекты без камер
  await page.getByRole("button", { name: /Фильтр/ }).click();
  await page.getByRole("button", { name: /^нет \d+$/ }).click();
  await expect(table.getByRole("row", { name: /Дверь серверной/ })).toHaveCount(0);
  await find.fill("Датчик открытия ворот");
  await table
    .getByRole("row", { name: /Датчик открытия ворот/ })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Связать с камерами…" }).click();
  const win = page.getByRole("dialog");
  // Только камеры домена объекта; одноимённые различает устройство над камерой
  await expect(win.getByRole("checkbox", { name: /^Коридор 1/ })).toHaveCount(1);
  await expect(win.getByRole("listitem").filter({ hasText: "Коридор 1" })).toContainText("Dahua NVR");
  await win.getByRole("checkbox", { name: "Коридор 2" }).first().check();
  await win.getByRole("button", { name: "Связать (1)" }).click();
  await apply(page);
  await expect
    .poll(async () => {
      const [gate] = await list(stand.url, "q=Датчик открытия ворот");
      const cameras = gate?.properties["cameras"];
      return Array.isArray(cameras) && cameras.length === 1 ? String(cameras[0]) : "";
    })
    .toMatch(/^[\d]{8}-0000-4000-8000-000000000000$/);
});

test("F250: «Подобъекты» контроллера — та же таблица, все уровни", async ({ page, openApp }) => {
  await openApp(`#node=${ROOT}&tab=kids`);
  const table = page.getByRole("table");
  await page.getByPlaceholder(/Название, адрес/).fill("Контроллер этажа");
  await expect(table.getByRole("row", { name: /Контроллер этажа/ })).toBeVisible();
  await page.getByPlaceholder(/Название, адрес/).fill("Дверь серверной");
  await expect(table.getByRole("row", { name: /Дверь серверной/ })).toBeVisible();
});

test("G1: карточка объекта — камеры, главная и видео; карточка камеры — объекты СКУД", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DOOR}&tab=gen`);
  const cams = page.getByRole("region", { name: "Камеры" });
  await expect(cams.getByText("Главная")).toBeVisible();
  await expect(cams.locator("video")).toBeVisible();
  await cams.getByRole("button", { name: "Сделать главной" }).click();
  await apply(page);
  await expect.poll(async () => (await read(stand.url, DOOR)).properties["cameras"]).toEqual([id(30000049), CAM1]);
  await page.setViewportSize({ width: 1366, height: 520 });
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${CAM1}&tab=gen`);
  const acs = page.getByRole("region", { name: "Объекты СКУД" });
  await expect(acs.getByRole("button", { name: "Дверь серверной" })).toBeVisible();
  // Главная камера названа тегом в строке, оглавление «На этой странице» ведёт к блоку
  await expect(acs.getByRole("listitem").filter({ hasText: "Зона серверной" }).locator(".tag")).toHaveText("Главная");
  await expect(acs.getByRole("listitem").filter({ hasText: "Дверь серверной" }).locator(".tag")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "На этой странице" })
    .getByRole("button", { name: /Объекты СКУД/ })
    .click();
  await expect(acs).toBeInViewport();
  await expect(acs.getByRole("button", { name: "Зона серверной" })).toBeVisible();
});

test("G1: событие объекта СКУД в журнале — кнопка «Видео» главной камеры", async ({ page, openApp, stand }) => {
  await openApp("#node=" + ROOT);
  const sent = await recorded(stand.url, CAM1);
  const when = new Date(sent).toISOString();
  await post(stand.url, "/test/events", {
    type: "journal.event",
    deviceId: READER_IN,
    event: {
      at: when,
      occurredAt: when,
      text: "Доступ разрешён",
      kind: "io.input",
      level: "info",
      source: "acfa_sensor",
    },
  });
  await page.goto(`${page.url().split("#")[0] ?? ""}#log`);
  await page.locator(".pj-r").filter({ hasText: "Доступ разрешён" }).first().click();
  const panel = page.getByRole("complementary", { name: "Подробности события" });
  await panel.getByRole("button", { name: "Видео: Коридор 1 (главная)" }).click();
  await expect(page.locator("main")).toContainText("Коридор 1");
  // Не живое видео, а архив с момента события
  // Минуты те же в любом часовом поясе; секунды — за 3 с до события
  const minute = (ms: number) => String(new Date(ms).getUTCMinutes()).padStart(2, "0");
  const minutes = [...new Set([minute(sent - 6000), minute(sent)])].join("|");
  await expect(page.locator(".vw-mode.arc")).toContainText(new RegExp(`\\d{2}:(${minutes}):\\d{2}`));
});

test("G1: меню объекта в дереве — «Открыть видео» у объекта с камерами", async ({ page, openApp }) => {
  await openApp(`#node=${READER_IN}&tab=gen`);
  await page
    .locator("#tree")
    .getByRole("treeitem", { name: /Считыватель серверной/ })
    .first()
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Открыть видео" }).click();
  await expect(page.locator("main")).toContainText("Коридор 1");
});

test("F248: у шлейфа — считыватели снятия с охраны списком с галочками в окне", async ({ page, openApp, stand }) => {
  const fence = id(30000090);
  await openApp(`#node=${fence}&tab=gen`);
  await expect(page.getByText("Датчик 0, Датчик 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Выбрать…" }).click();
  const win = page.getByRole("dialog", { name: "Считыватели снятия с охраны" });
  await win.getByRole("checkbox", { name: "Датчик 1", exact: true }).uncheck();
  await win.getByRole("checkbox", { name: "Датчик 2", exact: true }).check();
  await win.getByRole("button", { name: "Выбрать (2)" }).click();
  await expect(page.getByText("Датчик 0, Датчик 2", { exact: true })).toBeVisible();
  await apply(page);
  await expect
    .poll(
      async () => ((await read(stand.url, fence)).properties["properties"] as Record<string, unknown>)["disarmReaders"],
    )
    .toEqual([id(30000084), id(30000086)]);
});

test("F250: строка таблицы открывает свой объект, меню строки — про этот объект", async ({ page, openApp }) => {
  await openApp(`#node=${ROOT}&tab=kids`);
  const row = page.getByRole("table").getByRole("row", { name: /Контроллер этажа/ });
  await page.getByPlaceholder(/Название, адрес/).fill("Контроллер этажа");
  await row.locator("td").nth(1).click();
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Контроллер этажа");
  await page.goBack();
  await page.getByPlaceholder(/Название, адрес/).fill("Контроллер этажа");
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await expect(page.getByText("Вернуться к настройке")).toBeVisible();
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Контроллер этажа");
});

test("F250: меню строки таблицы домена — параметры объекта строки", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  await page.getByRole("radio", { name: /^СКУД · \d+$/ }).click();
  await page.getByPlaceholder(/Название, адрес/).fill("Контроллер этажа");
  await page
    .getByRole("table")
    .getByRole("row", { name: /Контроллер этажа/ })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await expect(page.getByText("Вернуться к настройке")).toBeVisible();
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Контроллер этажа");
});

test("F247: кнопка в шапке объекта СКУД открывает мастер единицы СКУД, а при отказе по праву её нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CTRL_ID}&tab=gen`);
  await page.getByRole("button", { name: "Добавить единицу" }).first().click();
  await expect(page.getByRole("dialog", { name: "Добавить единицу СКУД" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Не openApp: он сбрасывает стенд, и пользователь снова root
  await post(stand.url, "/test/act-as", { login: "commissioning" });
  await page.reload();
  await expect(page.getByRole("button", { name: "Пользователь commissioning" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Контроллер этажа");
  await expect(page.getByRole("note").filter({ hasText: "уровень доступа к СКУД" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Добавить (единицу|ACFA)/ })).toHaveCount(0);
});

test("C35: группа зон — окно «Зоны», объект на сервере", async ({ page, openApp, stand }) => {
  await openApp(`#node=${FLOOR}&tab=kids`);
  await page.getByRole("button", { name: "Добавить единицу" }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("button", { name: /^Группа зон/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Имя", { exact: true }).fill("Группа проходной");
  await wizard.getByRole("button", { name: "Выбрать…" }).click();
  const pick = page.getByRole("dialog", { name: "Зоны" });
  await pick.getByRole("checkbox", { name: "Зона серверной" }).check();
  await pick.getByRole("button", { name: "Выбрать (1)" }).click();
  await wizard.getByRole("button", { name: /^Добавить$/ }).click();
  await expect
    .poll(
      async () =>
        (await list(stand.url, "kind=acfa_zonegroup")).find((u) => u.name === "Группа проходной")?.properties["zones"],
    )
    .toEqual([ZONE]);
});

test("F247: в окне добавления у пусконаладчика нет родителей с отказом по праву", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  await post(stand.url, "/test/act-as", { login: "commissioning" });
  await page.reload();
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Единицу СКУД…" }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("button", { name: /^Замок/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  const parents = wizard.getByLabel("Родительский объект");
  await expect(parents).toContainText("Коридор 1 (Камера)");
  await expect(parents).not.toContainText("Контроллер этажа");
  await expect(parents).not.toContainText("Эмулятор СКУД");
});

test("F250: «Заменить» заменяет камеры объекта, а не дополняет", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  await page.getByRole("radio", { name: /^СКУД · \d+$/ }).click();
  await page.getByPlaceholder(/Название, адрес/).fill("Дверь серверной");
  await page
    .getByRole("table")
    .getByRole("row", { name: /Дверь серверной/ })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Связать с камерами…" }).click();
  const win = page.getByRole("dialog");
  await win.getByRole("radio", { name: "Заменить" }).click();
  await win.getByRole("checkbox", { name: "Коридор 2" }).first().check();
  await win.getByRole("button", { name: /^Связать/ }).click();
  await apply(page);
  await expect.poll(async () => (await read(stand.url, DOOR)).properties["cameras"]).toEqual([id(30000049)]);
});

test("G1: «Открыть видео» есть и у зоны, и время из журнала не переходит на другую камеру", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${ZONE}&tab=gen`);
  await page
    .locator("#tree")
    .getByRole("treeitem", { name: /Зона серверной/ })
    .first()
    .click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Открыть видео" })).toBeVisible();
  await page.keyboard.press("Escape");
  const when = new Date(Date.now() - 20 * 60_000).toISOString();
  await post(stand.url, "/test/events", {
    type: "journal.event",
    deviceId: READER_IN,
    event: {
      at: when,
      occurredAt: when,
      text: "Доступ разрешён",
      kind: "io.input",
      level: "info",
      source: "acfa_sensor",
    },
  });
  await page.goto(`${page.url().split("#")[0] ?? ""}#log`);
  await page.locator(".pj-r").filter({ hasText: "Доступ разрешён" }).first().click();
  await page
    .getByRole("complementary", { name: "Подробности события" })
    .getByRole("button", { name: "Видео: Коридор 1" })
    .click();
  await expect(page.locator(".vw-mode.arc")).toBeVisible();
  // Другая камера из дерева открывается на живом видео
  await page
    .locator("#tree")
    .getByRole("treeitem", { name: /Коридор 2/ })
    .first()
    .click();
  await expect(page.locator("main")).toContainText("Коридор 2");
  await expect(page.locator(".vw-mode.arc")).toHaveCount(0);
});

// И-39: реле под дверью называет своими «Включить» и «Выключить», а вид «Реле» их не описывает
test("кнопки команд в карточке: у двери, шлейфа и реле СКУД каждая выполняется, без связи — выключены", async ({
  page,
  openApp,
  stand,
}) => {
  const units: Unit[] = [];
  for (const kind of ["acfa_lock", "acfa_fence", "relay"]) {
    const own = (await list(stand.url, `kind=${kind}`)).find((u) => Array.isArray(u.properties["operations"]));
    if (!own) throw new Error(`в наборе нет объекта ${kind} с командами`);
    units.push(own);
  }
  const words: Record<string, string[]> = {
    acfa_lock: ["Открыть", "Закрыть", "Заблокировать"],
    acfa_fence: ["Взять под охрану", "Снять с охраны"],
    relay: ["Включить", "Выключить"],
  };
  await openApp();
  for (const { uid, kind, properties } of units) {
    await page.goto(`${page.url().split("#")[0] ?? ""}#node=${uid}`);
    const block = page.getByText("Команды — для проверки настройки").locator("xpath=following-sibling::div[1]");
    await expect(block.getByRole("button")).toHaveText(words[kind] ?? []);
    for (const [i, word] of (words[kind] ?? []).entries()) {
      const answer = page.waitForResponse((r) => r.url().includes(`/units/${uid}/actions/`));
      await block.getByRole("button", { name: word, exact: true }).click();
      const res = await answer;
      expect([res.url().split("/").pop(), res.status()]).toEqual([(properties["operations"] as string[])[i], 200]);
      await expect(page.getByText(`${word}: выполнено`)).toBeVisible();
    }
  }

  const relay = units.at(-1)?.uid ?? "";
  await post(stand.url, "/test/events", { type: "device.signal", deviceId: relay, online: false, fault: "conn" });
  for (const word of words["relay"] ?? [])
    await expect(page.getByRole("button", { name: word, exact: true })).toBeDisabled();
});
