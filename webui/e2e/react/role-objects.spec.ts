import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });

// Права роли на объекты: дерево с правами, уровень нескольким объектам, микрофон и телеметрия вслед за камерой, макросы
const GUARD = "80000004-0000-4000-8000-000000000000";
interface Failed {
  roleId: string;
  objectId: string;
  code: string;
}
interface Unit {
  uid: string;
  kind: string;
  name: string;
  parentId: string | null;
  properties: { serverId?: string };
}
const get = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rights = async (url: string, id = GUARD) => {
  const { items } = await get<{ items: { objectId: string; levels: Record<string, string> }[] }>(
    `${url}/access/roles/${id}/objects?limit=1000`,
  );
  return Object.fromEntries(items.map((x) => [x.objectId, x.levels]));
};
const units = async (url: string, kind: string) =>
  (await get<{ items: Unit[] }>(`${url}/units?kind=${kind}&limit=1000`)).items;

const openRole = async (page: Page, role = "Охрана", all = true) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: role }).first().click();
  await page.locator("main").getByRole("tab", { name: "Исключения" }).click();
  if (all) await page.getByRole("button", { name: /^Все объекты/ }).click();
};
const find = (page: Page, text: string) => page.getByPlaceholder("Поиск: объект, тип или сервер").fill(text);
const row = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("checkbox", { name: `Выбрать объект «${name}»`, exact: true }) });
const level = (page: Page, name: string, cls: string) =>
  page.getByLabel(new RegExp(`^Исключение для «${name}»: ${cls}$`, "i"));
const bar = (page: Page) => page.getByRole("toolbar", { name: "Действия с выбранными объектами" });
const apply = async (page: Page) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: "Применить", exact: true }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
};

test("камера: телеметрия и микрофон меняются вместе с ней, «Вернуть как было» их возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openRole(page);
  await find(page, "Главный вход");
  const before = await rights(stand.url);
  await level(page, "Главный вход", "камеры").selectOption({ label: "Просмотр" });
  const along = page.getByRole("status").filter({ hasText: "Вместе с камерой изменены" });
  await expect(along).toContainText("Телеметрия → Обычный приоритет");
  await expect(level(page, "Главный вход", "телеметрия")).toHaveValue("NORMAL");
  // Телеметрию сменили отдельно: заметка о микрофонах остаётся
  await level(page, "Главный вход", "телеметрия").selectOption({ label: "Нет управления" });
  await expect(along).toContainText("«Микрофон» → Прослушивание");
  await expect(along).not.toContainText("Телеметрия");
  await level(page, "Главный вход", "телеметрия").selectOption({ label: "Обычный приоритет" });
  await along.getByRole("button", { name: "Вернуть как было" }).click();
  await expect(along).toHaveCount(0);
  await expect(level(page, "Главный вход", "телеметрия")).toHaveValue("");
  await level(page, "Главный вход", "камеры").selectOption({ label: "Нет доступа" });
  await apply(page);
  const cam = (await units(stand.url, "camera")).find((x) => x.name === "Главный вход");
  const mic = (await units(stand.url, "mic")).find((x) => x.parentId === cam?.uid);
  const after = await rights(stand.url);
  expect(after[cam?.uid ?? ""]).toEqual({ cam: "FORBID", tel: "NO" });
  expect(after[mic?.uid ?? ""]).toEqual({ mic: "FORBID" });
  expect(Object.keys(after).length).toBeGreaterThan(Object.keys(before).length);
});

test("«Применить к другим…»: тот же уровень получают отмеченные объекты этого типа", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openRole(page);
  await find(page, "Котёл 1");
  await level(page, "Котёл 1", "камеры").selectOption({ label: "Полный" });
  await row(page, "Котёл 1").getByRole("button", { name: "Применить к другим…" }).click();
  await expect(page.getByText("Выберите объекты, которым нужен такой же уровень, как у")).toBeVisible();
  // Образца в списке нет, камеры того же сервера — есть
  await expect(row(page, "Котёл 1")).toHaveCount(0);
  await find(page, "Котельная");
  await row(page, "Котёл 2").getByRole("checkbox").click();
  await row(page, "Щитовая")
    .getByRole("checkbox")
    .click({ modifiers: ["Shift"] });
  await expect(bar(page)).toContainText("Выбрано 2");
  await bar(page).getByRole("button", { name: "Задать уровень (2)" }).click();
  await expect(page.getByText("Уровень задан у 2 объектов. Изменения в черновике")).toBeVisible();
  await apply(page);
  const after = await rights(stand.url);
  for (const { uid, name } of (await units(stand.url, "camera")).filter((x) =>
    ["Котёл 1", "Котёл 2", "Щитовая"].includes(x.name),
  ))
    expect(after[uid], name).toEqual({ cam: "FULL", tel: "HIGHEST" });
});

test("права на макрос: правила стоят по запуску, уровень «Запуск разрешён» уходит на сервер", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openRole(page);
  await find(page, "Правило автоматизации");
  await expect(page.getByRole("row").filter({ hasText: /Вручную/ })).toBeVisible();
  const rule = "Открыть шлагбаум";
  await level(page, rule, ".+").selectOption({ label: "Запуск разрешён" });
  await page.getByRole("button", { name: /^Исключения · / }).click();
  await find(page, "");
  await expect(row(page, rule)).toBeVisible();
  await apply(page);
  // План называет каждое изменение: и четыре одинаковых, и снятое исключение
  await page.getByRole("button", { name: /^Все объекты/ }).click();
  await find(page, "Правило автоматизации");
  await page.getByRole("checkbox", { name: "Выбрать все объекты: Вручную" }).check();
  await bar(page).getByLabel("Правила автоматизации").selectOption({ label: "Без исключения" });
  await bar(page)
    .getByRole("button", { name: /^Задать уровень/ })
    .click();
  await page.getByRole("checkbox", { name: "Выбрать все объекты: По событию" }).check();
  await bar(page).getByLabel("Правила автоматизации").selectOption({ label: "Запуск разрешён" });
  await bar(page)
    .getByRole("button", { name: /^Задать уровень/ })
    .click();
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "«Открыть шлагбаум», правила автоматизации: Запуск разрешён → без исключения",
  );
  await expect(page.getByRole("dialog")).toContainText(
    /и ещё \d+, правила автоматизации: без исключения → Запуск разрешён/,
  );
  await page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).last().click();
  expect((await rights(stand.url))["macro:70000005-0000-4000-8000-000000000000"]).toEqual({ macro: "FULL" });
});

test("дерево: поиск и фильтр, «Убрать» возвращает права без исключения", async ({ page, openApp }) => {
  await openApp();
  await openRole(page, "Оператор", false);
  await expect(row(page, "Главный вход")).toBeVisible();
  // Микрофон стоит под своей камерой
  const rows = await page.getByRole("row").allInnerTexts();
  const at = (name: string) => rows.findIndex((x) => x.trim().startsWith(name));
  expect(at("1.1. Микрофон")).toBe(at("1. Главный вход") + 1);
  await page.getByRole("button", { name: /^Фильтр списка/ }).click();
  await page.getByRole("button", { name: /^Микрофон 1$/ }).click();
  await expect(row(page, "Запасной вход")).toHaveCount(0);
  await row(page, "Микрофон").getByRole("button", { name: "Убрать", exact: true }).click();
  await expect(page.getByText("Черновик: 1 изменение")).toBeVisible();
});

test("«Убрать» у камеры не снимает исключение, которое микрофону дали отдельно", async ({ page, openApp, stand }) => {
  await openApp();
  await openRole(page, "Оператор", false);
  const role = "80000003-0000-4000-8000-000000000000";
  const before = await rights(stand.url, role);
  await row(page, "Главный вход").getByRole("button", { name: "Убрать", exact: true }).click();
  await expect(row(page, "Микрофон")).toBeVisible();
  await apply(page);
  const gone = Object.keys(before).filter((id) => before[id]?.["cam"] === "FORBID");
  const after = await rights(stand.url, role);
  expect(after).toEqual(Object.fromEntries(Object.entries(before).filter(([id]) => !gone.includes(id))));
});

test("отбор считает по применённым правам: строка с правкой остаётся на месте", async ({ page, openApp }) => {
  await openApp();
  await openRole(page);
  await find(page, "Главный вход");
  await page.getByRole("button", { name: /^Фильтр списка/ }).click();
  await page.getByRole("button", { name: /^Папка устройств \d/ }).click();
  await level(page, "Главный вход", "камеры").selectOption({ label: "Просмотр" });
  await expect(page.getByRole("status").filter({ hasText: "Вместе с камерой изменены" })).toBeVisible();
  await expect(level(page, "Главный вход", "камеры")).toHaveValue("MON");
});

test("Shift отмечает только найденное; «Применить к другим…» возвращает прежний поиск", async ({ page, openApp }) => {
  await openApp();
  await openRole(page);
  await page.getByRole("button", { name: /^Фильтр списка/ }).click();
  await page.getByRole("group", { name: "тип" }).getByRole("button", { name: /^ещё/ }).click();
  await page.getByRole("button", { name: /^Микрофон \d/ }).click();
  const mics = page.getByRole("checkbox", { name: /^Выбрать объект «Микрофон/ });
  await expect(mics).toHaveCount(3);
  // Камеры стоят здесь ради микрофонов: отметить их нельзя
  await expect(page.getByRole("checkbox", { name: "Выбрать объект «Главный вход»" })).toHaveCount(0);
  await mics.first().click();
  await mics.last().click({ modifiers: ["Shift"] });
  await expect(bar(page)).toContainText("Выбрано 3");
  await find(page, "панели");
  await row(page, "Микрофон панели").getByRole("button", { name: "Применить к другим…" }).click();
  await expect(page.getByText("У всех объектов этого типа уже такой же уровень")).toBeVisible();
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(page.getByPlaceholder("Поиск: объект, тип или сервер")).toHaveValue("панели");
  await expect(mics).toHaveCount(1);
});

test("много объектов: план показывает всех, история называет каждого", async ({ page, openApp, stand }) => {
  await openApp();
  await openRole(page);
  await find(page, "Парковка");
  await page.getByRole("checkbox", { name: /^Выбрать все объекты: .*Парковка/ }).check();
  await bar(page).getByLabel("Камеры").selectOption({ label: "Полный" });
  await bar(page)
    .getByRole("button", { name: /^Задать уровень/ })
    .click();
  await page.getByRole("button", { name: "Применить…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(/и ещё \d+, камеры: без исключения → Полный/);
  await dialog.getByRole("button", { name: "Показать все объекты" }).click();
  await expect(dialog).not.toContainText(/и ещё \d+, камеры/);
  await clickApply(dialog.getByRole("button", { name: "Применить", exact: true }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
  const { items } = await get<{ items: { text: string }[] }>(`${stand.url}/access/history?limit=1`);
  const given = Object.entries(await rights(stand.url)).filter(([, levels]) => levels["cam"] === "FULL");
  const cams = new Map((await units(stand.url, "camera")).map((x) => [x.uid, x.name]));
  expect(given.length).toBeGreaterThan(3);
  const added = given.filter(([id]) => id !== "30000038-0000-4000-8000-000000000000");
  for (const [id] of added) expect(items[0]?.text).toContain(`«${cams.get(id) ?? ""}»`);
});

test("сервер без связи: права сохранены, консоль называет объект и повторяет запись", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openRole(page);
  await find(page, "Котёл 1");
  await level(page, "Котёл 1", "камеры").selectOption({ label: "Просмотр и архив" });
  await page.getByRole("button", { name: "Применить…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить", exact: true }).click();
  await expect(page.getByText("Изменения применены. Права не дошли до 1 объекта")).toBeVisible();
  const failed = async () => (await get<{ failedObjects?: Failed[] }>(`${stand.url}/access`)).failedObjects ?? [];
  expect((await failed()).map((x) => [x.roleId, x.code])).toEqual([[GUARD, "SERVER_OFFLINE"]]);
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByText("Права всё ещё не дошли до 1 объекта")).toBeVisible();
  const cam = (await units(stand.url, "camera")).find((x) => x.name === "Котёл 1");
  const server = page.getByRole("row").filter({ has: page.getByRole("button", { name: /Сервер — Котельная$/ }) });
  await expect(server).toContainText("Нет связи с сервером");
  await fetch(`${stand.url}/test/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "unit.link", deviceId: cam?.properties.serverId, online: true }),
  });
  await expect(page.getByRole("button", { name: "Повторить" })).toHaveCount(0);
  expect(await failed()).toEqual([]);
  // Пометка у сервера уходит сама, вслед за событием
  await expect(server).not.toContainText("Нет связи с сервером");
});

test("новая роль: план называет права по умолчанию", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("button", { name: "Новая роль", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя роли").fill("Патруль");
  for (let step = 0; step < 3; step++) await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "В черновик" }).click();
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(page.getByRole("dialog")).toContainText("Права по умолчанию роли «Патруль»");
});

test("сервер отказал: консоль не обещает, что права дойдут сами", async ({ page, openApp }) => {
  await page.route(/\/access$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const failedObjects = [
      { roleId: GUARD, objectId: "30000013-0000-4000-8000-000000000000", code: "PERMISSION_DENIED" },
    ];
    return route.fulfill({ response, json: { ...((await response.json()) as object), failedObjects } });
  });
  await openApp();
  await openRole(page);
  const note = page.getByRole("status").filter({ hasText: "Права не дошли до 1 объекта" });
  await expect(note).toContainText("сервер их не принял");
  await expect(note).not.toContainText("когда связь появится");
});

test("уровень понятен без списка: у архива, плагина и макроса назван тип доступа", async ({ page, openApp }) => {
  await openApp();
  await openRole(page);
  for (const [name, text] of [
    ["NAS", /Архив\s*Полный доступ/],
    ["Дашборды", /Плагин\s*Нет доступа/],
    ["Тревога на периметре", /Правило автоматизации\s*Запуск запрещён/],
  ] as const) {
    await find(page, name);
    await expect(page.locator(".obj-tbl .acc-exrow").first()).toContainText(text);
  }
  await expect(page.locator(".obj-tbl")).not.toContainText(/Нет ·/);
});
