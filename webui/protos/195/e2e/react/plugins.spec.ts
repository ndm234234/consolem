import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const SERVER = "20000002-0000-4000-8000-000000000000";
const EMPTY = "20000003-0000-4000-8000-000000000000";
const RAMP = "30000341-0000-4000-8000-000000000000";
const GATE = "30000342-0000-4000-8000-000000000000";
const PARKING = "30000343-0000-4000-8000-000000000000";
const ENTRY = "30000339-0000-4000-8000-000000000000";

interface Plugin {
  uid: string;
  kind: string;
  name: string;
  parentId: string | null;
  properties: Record<string, unknown>;
  status: { link?: string; conditions?: { type: string; status: string; reason: string }[] };
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Plugin;
/** Что сервер говорит о плагине: Started, Disabled, LicenseExceeded, Failed, ServerOffline. */
const reason = async (url: string, uid: string) =>
  (await read(url, uid)).status.conditions?.find((c) => c.type === "Ready")?.reason;
const under = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units?parentId=${uid}&limit=200`)).json()) as { items: Plugin[] }).items;
const row = (page: Page, name: string) =>
  page
    .getByRole("main")
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name, exact: true }) });
async function plan(page: Page, open: RegExp | string) {
  await page.getByRole("button", { name: open }).click();
  const dialog = page.getByRole("dialog");
  return { dialog, apply: () => clickApply(dialog.getByRole("button", { name: /^Применить/ })) };
}

test("«Плагины» сервера: состояние каждого плагина и причина, если он не работает", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=plugins`);
  await expect(row(page, "Шлюз вызывных панелей — рампа")).toContainText("Работает");
  await expect(row(page, "Шлюз вызывных панелей — рампа")).toContainText("demo_gateway 1.0.0");
  const gate = row(page, "Шлюз вызывных панелей — ворота");
  await expect(gate).toContainText("Не работает");
  await expect(gate).toContainText("Порт 5060 уже занят: его слушает «Шлюз вызывных панелей — рампа»");
  await expect(row(page, "Шлюз вызывных панелей — парковка")).toContainText(
    "Лицензии на плагины в домене заняты. Выключите другой плагин",
  );

  // «Службы» показывают остальное: плагин стоит в одном месте
  await page.getByRole("button", { name: "Службы", exact: true }).click();
  await expect(page.getByRole("main").getByText("Самодиагностика").first()).toBeVisible();
  await expect(page.getByRole("main").getByText("Шлюз вызывных панелей")).toHaveCount(0);
});

test("плагин выключают в списке: порт и лицензия достаются другим, состояние меняется само", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${SERVER}&tab=plugins`);
  await row(page, "Шлюз вызывных панелей — рампа").getByRole("switch").click();
  // До «Применить» на сервере всё по-прежнему
  await expect(row(page, "Шлюз вызывных панелей — рампа")).toContainText("Работает");
  const { dialog, apply } = await plan(page, "Показать план (1)");
  await expect(dialog).toContainText("плагин «Шлюз вызывных панелей — рампа» остановится");
  await apply();

  await expect(row(page, "Шлюз вызывных панелей — рампа")).toContainText("Выключен");
  await expect(row(page, "Шлюз вызывных панелей — ворота")).toContainText("Работает");
  await expect(row(page, "Шлюз вызывных панелей — парковка")).toContainText("Работает");
  expect(await reason(stand.url, RAMP)).toBe("Disabled");
  expect(await reason(stand.url, GATE)).toBe("Started");
  expect(await reason(stand.url, PARKING)).toBe("Started");
});

test("карточка плагина: причина ведёт к полю, после правки плагин работает", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GATE}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Включён · не работает")).toBeVisible();
  await expect(main.getByText("Порт 5060 уже занят")).toBeVisible();
  // Плагин — объект, модуль — программа: слова те же, что на вкладке
  await expect(main.getByText("модуль demo_gateway")).toBeVisible();
  await main.getByRole("button", { name: "К полю «Порт»" }).click();
  const port = main.getByLabel("Порт", { exact: true });
  await expect(port).toBeFocused();
  await port.fill("5070");
  await (await plan(page, "Показать план (1)")).apply();
  await expect(main.getByText("Включён · работает")).toBeVisible();
  await expect(main.getByText("Порт 5060 уже занят")).toHaveCount(0);
  expect(await reason(stand.url, GATE)).toBe("Started");
});

test("карточка плагина без лицензии: что сделать и ссылка на лицензии", async ({ page, openApp }) => {
  await openApp(`#node=${PARKING}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Включён · не хватает лицензии")).toBeVisible();
  await expect(main.getByText("Выключите другой плагин в домене или добавьте лицензию")).toBeVisible();
  await main.getByRole("button", { name: "К опциям / лицензиям" }).click();
  await expect(page.getByRole("main").getByText("Система плагинов").first()).toBeVisible();
});

test("плагин с объектами выключают в карточке: план говорит, что остановится", async ({ page, openApp, stand }) => {
  const [panel] = await under(stand.url, ENTRY);
  expect(panel?.status.link).toBe("online");
  await openApp(`#node=${ENTRY}`);
  const main = page.getByRole("main");
  const stops = "Объекты под ним перестанут работать: 1.";
  await main.getByRole("switch", { name: /^Включён/ }).click();
  await expect(main.getByText(stops)).toBeVisible();
  const { dialog, apply } = await plan(page, "Показать план (1)");
  await expect(dialog).toContainText(stops);
  await apply();
  await expect(main.getByText("Выключен", { exact: true })).toBeVisible();
  expect(await reason(stand.url, ENTRY)).toBe("Disabled");
  expect((await read(stand.url, panel?.uid ?? "")).status.link).toBe("unknown");

  // Объект под плагином называет причину и ведёт к плагину
  await page.evaluate(`location.hash = "#node=${panel?.uid ?? ""}"`);
  await expect(
    main.getByText("Объект не работает: плагин «Шлюз вызывных панелей — проходная» выключен."),
  ).toBeVisible();
  await main.getByRole("button", { name: "Открыть плагин" }).click();
  await expect(main.getByLabel("Имя", { exact: true })).toHaveValue("Шлюз вызывных панелей — проходная");
});

test("«Добавить плагин» с вкладки: новый плагин встаёт в список с номером и состоянием", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${EMPTY}&tab=plugins`);
  const before = new Set((await under(stand.url, EMPTY)).map((u) => u.uid));
  await page.getByRole("main").getByRole("button", { name: "Добавить плагин" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Имя", { exact: true }).fill("Шлюз — проверка");
  await dialog.getByRole("button", { name: /^(Добавить|Создать)/ }).click();
  await expect
    .poll(async () =>
      (await under(stand.url, EMPTY)).filter((u) => !before.has(u.uid)).map((u) => u.properties["short"]),
    )
    .toEqual(["1"]);
});

test("система без плагинов: у сервера нет вкладки «Плагины»", async ({ page, openApp }) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: { origin?: { plugin?: string } }[] };
    for (const { origin } of body.items) delete origin?.plugin;
    await route.fulfill({ response, json: body });
  });
  await openApp(`#node=${SERVER}&tab=gen`);
  await expect(page.getByRole("button", { name: "Службы", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Плагины", exact: true })).toHaveCount(0);
});
