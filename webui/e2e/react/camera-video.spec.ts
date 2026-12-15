import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const CAMERA = "30000013-0000-4000-8000-000000000000";
const SUB = "30000013-0002-4000-8000-000000000000";

interface Unit {
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
async function sendOn(page: Page) {
  await page.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Включить" }).click();
}

test("поток: параметры камеры под замком, пока консоль их не пишет", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  await expect(streams.getByRole("group").first()).toHaveAttribute("aria-label", "Основной");
  const main = streams.getByRole("group", { name: "Основной" });
  await expect(main.getByLabel("Кодек", { exact: true })).toHaveCount(0);
  await sendOn(page);
  await expect(main.getByLabel("Кодек", { exact: true })).toBeVisible();
});

test("поток и камера: правка одним планом", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await sendOn(page);
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  const sub = streams.getByRole("group", { name: "Второй" });
  await sub.getByLabel("Кадров в секунду").fill("4");
  await sub.getByLabel("Кадров в секунду").press("Tab");
  await expect(sub.getByText("Меньше 6 к/с")).toBeVisible();
  await streams.getByRole("button", { name: "Отменить" }).click();
  await expect(sub.getByLabel("Кадров в секунду")).toHaveValue("12");
  await sub.getByLabel("Кадров в секунду").fill("10");
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect(page.getByText(/^Применено: .*: 2 изменения/)).toBeVisible();
  expect((await read(stand.url, SUB)).properties["fps"]).toBe(10);
  expect((await read(stand.url, CAMERA)).properties["streamsMode"]).toBe("console");
});

test("маска приватности: прямоугольник на кадре", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const mask = page.getByRole("region", { name: "Маска приватности" });
  await mask.getByRole("button", { name: "Прямоугольник" }).click();
  const frame = mask.getByRole("application");
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  const masks = (await read(stand.url, CAMERA)).properties["privacyMasks"] as { points: number[][] }[];
  expect(masks).toHaveLength(1);
  expect(masks[0]?.points).toHaveLength(4);
});

test("надпись на кадре: новая — в план", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const text = page.getByRole("region", { name: "Наложение текста" });
  await text.getByRole("button", { name: "Добавить надпись" }).click();
  await text.getByRole("application").click({ position: { x: 60, y: 60 } });
  await text.locator(".ot-inl").fill("Северный вход");
  await text.locator(".ot-inl").press("Enter");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  const list = (await read(stand.url, CAMERA)).properties["overlayTexts"] as { text: string }[];
  expect(list.map((x) => x.text)).toContain("Северный вход");
});

test("настройки с устройства: окно «Сейчас — Станет»", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await sendOn(page);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Загрузить настройки с устройства…" }).click();
  await expect(page.getByRole("dialog").getByText("На камере")).toBeVisible();
  await page.getByRole("button", { name: "Отменить" }).click();
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Сбросить к умолчаниям…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Добавить в план/ }).click();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await dialog.getByRole("button", { name: /Применить/ }).click();
  await expect(page.getByText(/^Применено: .*: \d+ изменени./)).toBeVisible();
});

test("списки: детекторы ищут, периферию выключают, доступ объясняют", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByPlaceholder("Имя или тип детектора…").fill("линии");
  await expect(page.getByText("Детектор 10")).toBeVisible();
  await expect(page.getByText("Детектор 12")).toHaveCount(0);
  await page
    .getByRole("tab", { name: "Периферия" })
    .or(page.getByRole("button", { name: "Периферия" }))
    .first()
    .click();
  const row = page.getByRole("row", { name: /Реле замка/ });
  await expect(row.getByRole("switch")).toBeChecked();
  await page
    .getByRole("tab", { name: "Доступ" })
    .or(page.getByRole("button", { name: "Доступ" }))
    .first()
    .click();
  await expect(page.getByText(/Видят \d+ из \d+/)).toBeVisible();
});

test("система без streamsMode: переключателя нет, поля не под замком", async ({ page, openApp }) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: { schema: { properties?: Record<string, unknown> } }[] };
    for (const { schema } of body.items) delete schema.properties?.["streamsMode"];
    await route.fulfill({ response, json: body });
  });
  await openApp(`#node=${CAMERA}&tab=vid`);
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  await expect(streams.getByRole("group", { name: "Основной" }).getByLabel("Кодек", { exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Отправлять настройки устройству" })).toHaveCount(0);
  await expect(page.locator(".cs-mode")).toHaveCount(0);
});

test("маска приватности: нарисованное ждёт и после другой вкладки", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const mask = page.getByRole("region", { name: "Маска приватности" });
  const rows = mask.locator(".pm-row");
  const n = await rows.count();
  await mask.getByRole("button", { name: "Прямоугольник" }).click();
  const frame = mask.getByRole("application");
  // Щелчок ждёт, пока кадр встанет на место
  for (const at of [80, 200]) await frame.click({ position: { x: at, y: at } });
  await expect(rows).toHaveCount(n + 1);
  await page.getByRole("button", { name: "Архив", exact: true }).first().click();
  await expect(mask).toHaveCount(0);
  await page
    .getByRole("button", { name: /^Видео/ })
    .first()
    .click();
  await expect(rows).toHaveCount(n + 1);
  await expect(mask.getByRole("button", { name: "Отменить", exact: true })).toBeEnabled();
  await mask.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(rows).toHaveCount(n);
});

test("надпись на кадре: двойной щелчок выделяет текст, Escape возвращает прежний", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const text = page.getByRole("region", { name: "Наложение текста" });
  await text.getByRole("button", { name: "Добавить надпись" }).click();
  await text.getByRole("application").click({ position: { x: 60, y: 60 } });
  const field = text.locator(".ot-inl");
  await field.fill("Северный вход");
  await field.press("Enter");
  const name = text.locator(".ot-name").last();
  await text.locator(".ot-a").last().dblclick();
  await page.keyboard.type("Другое");
  await expect(field).toHaveValue("Другое");
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(name).toHaveText("Северный вход");
  // Ушли из поля — новый текст остаётся
  await text.locator(".ot-a").last().dblclick();
  await page.keyboard.type("Южный вход");
  await text.locator(".pm-h").first().click();
  await expect(name).toHaveText("Южный вход");
});

test("поток: негодное число возвращает прежнее, меньше предела — предел; после «Применить» раздел закрыт", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await sendOn(page);
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  const sub = streams.getByRole("group", { name: "Второй" });
  const fps = sub.getByLabel("Кадров в секунду");
  for (const value of ["", "0"]) {
    await fps.fill(value);
    await fps.press("Tab");
    await expect(fps).toHaveValue("12");
  }
  const rate = sub.getByLabel("Битрейт", { exact: true });
  await rate.fill("10");
  await rate.press("Tab");
  await expect(rate).toHaveValue("64");
  await page.getByRole("button", { name: /Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("row", { name: /«Второй»: битрейт 512 кбит\/с 64 кбит\/с/ })).toBeVisible();
  await dialog.getByRole("button", { name: /Применить/ }).click();
  await expect.poll(async () => (await read(stand.url, SUB)).properties["bitrateKbps"]).toBe(64);
  await expect(streams.getByRole("button", { name: "Отменить" })).toHaveCount(0);
});

test("поток удаляют шагом плана: до «Применить» сервер его хранит, «Отменить» возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await sendOn(page);
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  await streams.getByRole("button", { name: "Удалить поток Второй" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("1");
  await page.keyboard.press("Enter");
  await expect(streams.getByRole("group", { name: "Второй" })).toHaveCount(0);
  await page.getByRole("button", { name: /Показать план/ }).click();
  await expect(dialog.getByRole("row", { name: /Удалить: поток «Второй» — будет удалён/ })).toBeVisible();
  await page.keyboard.press("Escape");
  expect((await read(stand.url, SUB)).properties["fps"]).toBe(12);
  await streams.getByRole("button", { name: "Отменить" }).click();
  await expect(streams.getByRole("group", { name: "Второй" })).toBeVisible();
});
