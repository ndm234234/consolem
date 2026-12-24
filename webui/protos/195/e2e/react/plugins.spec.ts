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
/** Ответы сервера об объектах, как их прислала бы другая система. */
async function patchUnits(page: Page, change: (u: Plugin) => object) {
  await page.route(/\/units(\/[\w-]+)?(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as Plugin | { items: Plugin[] };
    const json =
      "items" in body
        ? { ...body, items: body.items.map((u) => ({ ...u, ...change(u) })) }
        : { ...body, ...change(body) };
    await route.fulfill({ response, json });
  });
}
interface Kind {
  kind: string;
  parents?: string[];
  schema: { properties: Record<string, object> };
}
async function patchKind(page: Page, kind: string, change: (k: Kind) => void) {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Kind[] };
    for (const k of body.items) if (k.kind === kind) change(k);
    await route.fulfill({ response, json: body });
  });
}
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

  await expect(page.getByRole("main").getByText("Показано: 1–3 из 3 плагинов")).toBeVisible();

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

test("правка на вкладке помечает блок, «Отменить» в его заголовке убирает её", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=plugins`);
  const toggle = row(page, "Шлюз вызывных панелей — рампа").getByRole("switch");
  const block = page.getByRole("main").getByRole("region", { name: "Плагины", exact: true });
  await toggle.click();
  await expect(block.getByText("В плане", { exact: true })).toBeVisible();
  await block.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("плагин, который добавил другой человек, появляется в открытом списке сам", async ({ page, openApp, stand }) => {
  await openApp(`#node=${EMPTY}&tab=plugins`);
  await expect(page.getByRole("main").getByText("На сервере нет плагинов")).toBeVisible();
  const { kind } = await read(stand.url, RAMP);
  const answer = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "plugin-by-other" },
    body: JSON.stringify({ items: [{ kind, name: "Шлюз — от коллеги", parentId: EMPTY, properties: {} }] }),
  });
  expect(answer.ok).toBe(true);
  await expect(row(page, "Шлюз — от коллеги")).toContainText("Нет лицензии");
});

test("система не говорит, работает ли плагин: о связи — те же слова, что у других объектов", async ({
  page,
  openApp,
}) => {
  await patchUnits(page, (u) =>
    u.uid === GATE ? { status: { link: "offline", observed: { fault: "conn" }, conditions: [] } } : {},
  );
  const status = { link: "offline", observed: { fault: "conn" } };
  await page.route(/\/tree/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items?: { id: string; unit?: object }[] };
    for (const n of body.items ?? []) if (n.id === GATE) n.unit = { ...n.unit, status };
    await route.fulfill({ response, json: body });
  });
  await openApp(`#node=${GATE}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Включён · нет сигнала: нет связи")).toBeVisible();
  const node = page.getByRole("treeitem", { name: /Шлюз вызывных панелей — ворота/ });
  await expect(node.getByRole("img", { name: "Нет сигнала: нет связи с устройством" })).toBeVisible();
  await expect(main.getByText("Нет сигнала: Нет связи с устройством.")).toBeVisible();
  await page.evaluate(`location.hash = "#node=${SERVER}&tab=plugins"`);
  await expect(row(page, "Шлюз вызывных панелей — ворота")).toContainText("Нет сигнала");
});

test("причина — в поле на другой вкладке: ссылка открывает вкладку и ставит фокус", async ({ page, openApp }) => {
  await patchKind(page, "demo_gateway/GATEWAY", (k) => {
    k.schema.properties["port"] = {
      ...k.schema.properties["port"],
      "x-ui-tab": { key: "test.net", text: "Связь шлюза", lang: "ru" },
    };
  });
  await openApp(`#node=${GATE}`);
  const main = page.getByRole("main");
  await expect(main.getByLabel("Порт", { exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: "К полю «Порт»" }).click();
  await expect(main.getByLabel("Порт", { exact: true })).toBeFocused();
});

test("плагин под плагином называет верхний, который не работает", async ({ page, openApp, stand }) => {
  const [panel] = await under(stand.url, ENTRY);
  await patchKind(page, panel?.kind ?? "", (k) => k.parents?.push("server"));
  await openApp(`#node=${ENTRY}`);
  const main = page.getByRole("main");
  await main.getByRole("switch", { name: /^Включён/ }).click();
  await (await plan(page, "Показать план (1)")).apply();
  await expect(main.getByText("Выключен", { exact: true })).toBeVisible();
  await page.evaluate(`location.hash = "#node=${panel?.uid ?? ""}"`);
  await expect(main.getByText("плагин «Шлюз вызывных панелей — проходная» выключен.")).toBeVisible();
});

test("плагин нельзя изменить: переключатель в списке закрыт и называет причину", async ({ page, openApp }) => {
  await patchUnits(page, (u) => (u.uid === RAMP ? { denied: [{ ability: "edit", feature: "DEVICES_SETUP" }] } : {}));
  await openApp(`#node=${SERVER}&tab=plugins`);
  const toggle = row(page, "Шлюз вызывных панелей — рампа").getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-disabled", "true");
  await expect(toggle).toHaveAttribute("title", /^Вы не можете изменить этот объект\. Для этого нужна функция роли/);
  await expect(row(page, "Шлюз вызывных панелей — ворота").getByRole("switch")).not.toHaveAttribute("title");
});

test("объекты под плагином не прочитаны: план всё равно говорит о них", async ({ page, openApp }) => {
  await page.route(new RegExp(`/units\\?.*parentId=${ENTRY}`), (route) => route.fulfill({ status: 500, json: {} }));
  await openApp(`#node=${ENTRY}`);
  await page
    .getByRole("main")
    .getByRole("switch", { name: /^Включён/ })
    .click();
  await expect(page.getByRole("main").getByText("Если под ним есть объекты, они перестанут работать.")).toBeVisible();
});

test("карточка плагина: причина ведёт к полю, после правки плагин работает", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GATE}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Включён · не работает")).toBeVisible();
  await expect(main.getByText("Порт 5060 уже занят")).toBeVisible();
  const node = page.getByRole("treeitem", { name: /Шлюз вызывных панелей — ворота/ });
  await expect(node.getByRole("img", { name: "Плагин не работает" })).toBeVisible();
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
  const stops = "Объекты прямо под ним перестанут работать: 1.";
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
  // Консоль открывает новый плагин сама
  await expect(page.getByRole("main").getByLabel("Имя", { exact: true })).toHaveValue("Шлюз — проверка");
  const path = page.getByRole("main").getByRole("navigation", { name: "Путь к объекту" });
  await path.getByRole("button", { name: "Сервер — Филиал" }).click();
  await page.getByRole("button", { name: "Плагины", exact: true }).click();
  await expect(row(page, "Шлюз — проверка")).toContainText("Нет лицензии");
  await expect(row(page, "Шлюз — проверка").getByRole("cell").first()).toHaveText("1");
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
