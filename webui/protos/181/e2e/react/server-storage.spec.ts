import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 181: хранилища сервера и камеры — цвет, диски сервера, архив тревог, состояние, временный архив, встроенное хранилище
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const SERVER = id(20000001);
const OFFICE = id(50000001);
const BACKUP = id(50000024);
const FAILOVER = id(50000027);
const CAMERA = id(30000043);
const EDGE = id(30000045);
const EDGE_OWNER = id(30000044);

interface Read {
  uid: string;
  name: string;
  version: string;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Read;
const list = async (url: string, query: string) =>
  ((await (await fetch(`${url}/units?${query}`)).json()) as { items: Read[] }).items;
const apply = async (page: Page, n: number) => {
  await page.getByRole("button", { name: `Показать план (${n})` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Применить (${n})` })
    .click();
};

test("цвет: выбор в карточке доходит до сервера, «Без цвета» пишет null", async ({ page, openApp, stand }) => {
  await openApp(`#node=${BACKUP}&tab=arch`);
  const group = page.getByRole("radiogroup", { name: "Цвет" });
  await expect(group.getByRole("radio", { name: "Зелёный" })).toBeChecked();
  await group.getByRole("radio", { name: "Красный" }).click();
  // В плане — название цвета, а не его код (проход за человека)
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByRole("dialog").getByRole("row", { name: /Зелёный\s+Красный/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, BACKUP)).properties["color"]).toBe("#E5484D");
  await group.getByRole("radio", { name: "Без цвета" }).click();
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, BACKUP)).properties["color"] ?? null).toBeNull();
});

test("цвет: стрелки двигают выбор по палитре", async ({ page, openApp }) => {
  await openApp(`#node=${OFFICE}&tab=arch`);
  const group = page.getByRole("radiogroup", { name: "Цвет" });
  await group.getByRole("radio", { name: "Синий" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Зелёный" })).toBeChecked();
});

test("мастер: новому хранилищу сервера предлагает первый свободный цвет", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее" });
  await next.click();
  await wizard.getByLabel("Имя").fill("Цветной архив");
  // Синий и зелёный заняты хранилищами сервера
  await expect(wizard.getByRole("radio", { name: "Оранжевый" })).toBeChecked();
  await next.click();
  await next.click();
  await wizard.getByRole("button", { name: "Создать хранилище" }).click();
  await expect(page.getByText("Хранилище создано")).toBeVisible();
  const made = (await list(stand.url, `implements=vms.archive/1&parentId=${SERVER}`)).find(
    (a) => a.name === "Цветной архив",
  );
  expect(made?.properties["color"]).toBe("#F2A93B");
});

test("диски сервера: итоги, строки, развернуть и свернуть", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const card = page.locator("section.sdk");
  await expect(card).toContainText("Всего: 128,3 ТБ");
  await expect(card).toContainText("Свободно: 48,8 ТБ");
  await expect(card.locator("li.sdk-row")).toHaveCount(6);
  await expect(card.locator('li[data-disk="C:"]')).toContainText("системный");
  await expect(card.locator('li[data-disk="C:"]')).toContainText("занято другими файлами");
  await card.getByRole("button", { name: "Показать все (14)" }).click();
  await expect(card.locator("li.sdk-row")).toHaveCount(14);
  await card.getByRole("button", { name: "Свернуть" }).click();
  await expect(card.locator("li.sdk-row")).toHaveCount(6);
});

test("диски сервера: сервер не сообщает свободное место — чисел нет", async ({ page, openApp }) => {
  // Ответы о сервере приходят без freeBytes: так отвечает сервер, который не знает свободного места
  await page.route(/\/units(\/|\?)/, async (route) => {
    const res = await route.fetch();
    const text = await res.text();
    await route.fulfill({ response: res, body: text.replaceAll(/,?\s*"freeBytes":\s*\d+/g, "") });
  });
  await openApp(`#node=${SERVER}&tab=disk`);
  const card = page.locator("section.sdk");
  await expect(card.getByText("Сервер не сообщает, сколько места свободно.").first()).toBeVisible();
  await expect(card).not.toContainText("Свободно:");
  await expect(card).not.toContainText(/свободно \d/);
});

test("архив тревог у камеры: выбор доходит до сервера, «Как основной» пишет null", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const select = page.getByRole("combobox", { name: "Архив тревог" });
  await expect(select.locator("option").first()).toHaveText("Как основной");
  await expect(page.getByText("Сюда сервер пишет видео тревоги, которую поднял оператор.")).toBeVisible();
  await select.selectOption({ index: 1 });
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByRole("dialog").getByRole("row", { name: /Как основной\s+Хранилище — Офис/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, CAMERA)).properties["alarmArchiveId"]).toBe(OFFICE);
  await select.selectOption({ label: "Как основной" });
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, CAMERA)).properties["alarmArchiveId"] ?? null).toBeNull();
});

test("архив тревог в таблице сервера: правка идёт в план камеры", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const select = page.getByRole("combobox", { name: /^Архив тревог: / }).first();
  await expect(select).toBeVisible();
  const label = (await select.getAttribute("aria-label")) ?? "";
  const camera = (await list(stand.url, `implements=vms.camera/1&serverId=${SERVER}&limit=200`)).find(
    (c) => c.name === label.replace("Архив тревог: ", ""),
  );
  expect(
    await page.evaluate(
      "(() => { const e = document.querySelector('.lan-wrap'); return e.scrollWidth <= e.clientWidth; })()",
    ),
  ).toBe(true);
  await select.selectOption({ index: 1 });
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, camera?.uid ?? "")).properties["alarmArchiveId"]).toBeTruthy();
});

test("плитки хранилища: «Занято» в байтах, «Защищено», «Состояние»", async ({ page, openApp }) => {
  await openApp(`#node=${OFFICE}&tab=arch`);
  await expect(page.getByText("Защищено от перезаписи")).toBeVisible();
  await expect(page.getByText("Состояние", { exact: true })).toBeVisible();
  await expect(page.getByText(/\d+ % · (около )?[\d,\u00a0 ]+ ?[ТГ]Б/).first()).toBeVisible();
});

test("временный архив резервного сервера: поля закрыты, объяснение и камеры не направить", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${FAILOVER}&tab=arch`);
  await expect(
    page.getByText(
      "Сервер создал это хранилище сам, пока основной сервер не работает. Когда основной сервер вернётся, записи уйдут в архив репликации.",
    ),
  ).toBeVisible();
  await expect(page.locator("main .fx-closed")).not.toHaveCount(0);
  await expect(page.getByRole("button", { name: "Том", exact: true })).toBeDisabled();
  await page.getByRole("main").getByRole("button", { name: "Ещё", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /Добавить том/ })).toBeDisabled();
  await expect(page.getByRole("menuitem", { name: /Удалить хранилище/ })).toBeDisabled();
});

test("встроенное хранилище: имя сохраняется, строка об отправке называет камеру", async ({ page, openApp, stand }) => {
  await openApp(`#node=${EDGE}&tab=gen`);
  const owner = (await read(stand.url, EDGE_OWNER)).name;
  // У камеры отправка выключена: строка называет её и ведёт к ней
  await expect(page.getByText(`отправка выключена у камеры «${owner}»`, { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Открыть камеру" })).toBeVisible();
  // Камеру переключили на отправку из консоли — строка меняется без перезагрузки
  const camera = await read(stand.url, EDGE_OWNER);
  const res = await fetch(`${stand.url}/units/${EDGE_OWNER}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${camera.version}"` },
    body: JSON.stringify({ properties: { streamsMode: "console" } }),
  });
  expect(res.ok).toBe(true);
  await expect(page.getByText(`вместе с настройками камеры «${owner}»`, { exact: false })).toBeVisible();
  const name = page.locator("main").getByRole("textbox", { name: "Имя" });
  await name.fill("Карта в слоте 2");
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, EDGE)).name).toBe("Карта в слоте 2");
});

test("таблица камер сервера: на любой ширине окна видно имя камеры, строка не растёт вниз", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const cell = page.locator("table.lan-tbl-alarm tbody td:nth-child(2)").filter({ hasText: "Главный вход" }).first();
  await expect(cell).toBeVisible();
  for (let width = 1200; width <= 2600; width += 50) {
    await page.setViewportSize({ width, height: 900 });
    // Имя с адресом шире слова: сжатый столбец ломал бы их по букве
    await expect
      .poll(async () => (await cell.boundingBox())?.width ?? 0, { message: `столбец «Камера» при окне ${width}` })
      .toBeGreaterThanOrEqual(100);
    const height = (await cell.boundingBox())?.height ?? 0;
    expect(height, `высота строки при окне ${width}`).toBeLessThan(260);
  }
});
