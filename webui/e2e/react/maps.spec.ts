import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { applyOptions as apply, foot, openPlan, planOf } from "../options-plan.ts";
import { expect, test } from "../stand.ts";

// «Опции» → «Карты» (из прототипа 185): несколько поставщиков карт у домена (mapProviders, профиль vms.domain.maps/1 1.2).
// Набор demo — Axxon One: OpenStreetMap и Google. Яндекс, 2ГИС и DaData объявляет набор intellect-x
test.use({ ui: "new" });

type Provider = Record<string, unknown>;
interface Domain {
  uid: string;
  version: string;
  name: string;
  properties: { mapProviders?: Record<string, Provider>; map?: unknown };
  secrets?: Record<string, boolean>;
}
const domain = async (url: string, name = "Домен 1") => {
  const { items } = (await (await fetch(`${url}/units?kind=domain`)).json()) as { items: Domain[] };
  const found = items.find((d) => d.name === name);
  if (!found) throw new Error(`нет домена «${name}»`);
  return found;
};
const list = (page: Page) => page.locator(".mp-list");
const block = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const row = (page: Page, name: string) => list(page).getByRole("button", { name: new RegExp(`^${name}`) });
const showPlan = (page: Page) => foot(page).getByRole("button", { name: /^Показать план/ });
const add = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Добавить поставщика" }).click();
  await page.getByRole("menuitem", { name }).click();
};

/** Набор demo с правкой, страница «Карты». */
async function openPatched(page: Page, url: string, fixturePatch: object) {
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch }),
  });
  expect(res.ok).toBe(true);
  await page.goto(`${url}/webui/dist/e2e/index.html#opt=maps`);
}
const demo = () =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json"), "utf8")) as {
    units: (Domain & { kind: string })[];
    kinds: { kind: string; schema: { properties: Record<string, unknown> } }[];
  };
/** Правка другого администратора. */
async function foreign(url: string, properties: object) {
  const { uid, version } = await domain(url);
  const res = await fetch(`${url}/units/${uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
    body: JSON.stringify({ properties }),
  });
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
}
/** Спросит ли браузер, если закрыть вкладку сейчас. */
const asksToLeave = async (page: Page) =>
  (await page.evaluate("dispatchEvent(new Event('beforeunload', { cancelable: true }))")) === false;
const removeNow = async (page: Page) => {
  await page.getByRole("button", { name: "Удалить поставщика" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить поставщика" }).click();
};

test("карты: добавить Яндекс с ключами, масштабом и центром — сервер хранит настройки, ключей не отдаёт", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=maps", "intellect-x");
  await add(page, "Яндекс Карты");
  await expect(row(page, "Яндекс Карты")).toContainText("новый");
  await page.getByLabel("Название").fill("Город");
  await page.getByLabel("Ключ API").fill("TEST-tiles");
  await page.getByLabel("Ключ поиска адресов").fill("TEST-geo");
  await page.getByLabel("Ключ подсказок").fill("TEST-suggest");
  await page.getByLabel("Масштаб при открытии").fill("12");
  await expect(page.getByText("это океан")).toBeVisible();
  await page.getByLabel("Центр: широта").fill("59,94");
  await page.getByLabel("Центр: долгота").fill("30.31");
  await expect(page.getByText("это океан")).toBeHidden();
  // Новый поставщик — одна правка, сколько бы полей ни заполнили; ключи — своими строками
  await expect(foot(page)).toContainText("Не применено: 4 изменения");
  await apply(page);
  const saved = await domain(stand.url);
  expect(saved.properties.mapProviders?.["yandex"]).toEqual({
    name: "Город",
    zoomDefault: 12,
    center: { lat: 59.94, lon: 30.31 },
  });
  expect(saved.secrets).toMatchObject({ mapYandexKey: true, mapYandexGeocodeKey: true, mapYandexSuggestKey: true });
  expect(JSON.stringify(saved)).not.toContain("TEST-");
  // Соседи на месте; ключ на экране — только «Задан»
  expect(Object.keys(saved.properties.mapProviders ?? {}).toSorted()).toEqual(["google", "osm", "yandex"]);
  await expect(page.getByLabel("Ключ API")).toHaveValue("");
  await expect(page.getByLabel("Ключ API")).toHaveAttribute("placeholder", /^Задан/);
});

test("карты: ошибка масштаба — словами у своего поля, план не открыть, строка помечена", async ({ page, openApp }) => {
  await openApp("#opt=maps");
  await row(page, "OpenStreetMap").click();
  await page.getByLabel("Масштаб — не меньше").fill("12");
  const initial = page.getByLabel("Масштаб при открытии");
  await expect(initial).toHaveAttribute("aria-invalid", "true");
  await expect(initial).toHaveAccessibleDescription(/^Ввести целое число от 12 до /);
  await expect(row(page, "OpenStreetMap")).toContainText("ошибка");
  await expect(foot(page).getByRole("alert")).toContainText("OpenStreetMap");
  await expect(showPlan(page)).toBeDisabled();
  await initial.fill("13");
  await expect(row(page, "OpenStreetMap")).toContainText("изменён");
  await expect(showPlan(page)).toBeEnabled();
  // Адрес без номера картинки карту не покажет
  await page.getByLabel("Адрес карты").fill("https://maps.local/{z}/{x}.png");
  await expect(page.getByLabel("Адрес карты")).toHaveAccessibleDescription(/нужны \{z\} \(масштаб\)/);
  await page.getByRole("button", { name: "Вернуть обычный адрес" }).click();
  await expect(page.getByLabel("Адрес карты")).not.toHaveAttribute("aria-invalid", "true");
});

test("карты: слои Google — свои название, масштаб и центр; выключенный поставщик помечен", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=maps");
  await row(page, "Google Maps").click();
  const layer = (name: string) => block(page, `Слой «${name}»`);
  // У слоя без названия — подпись слоя, как у клиента
  await expect(layer("Гибрид").getByLabel("Название")).toHaveValue("Google Гибрид");
  await layer("Гибрид").getByRole("switch", { name: "Включён" }).click();
  await layer("Гибрид").getByLabel("Название").fill("Снимок с улицами");
  await layer("Гибрид").getByLabel("Масштаб — не больше").fill("18");
  await layer("Карта").getByRole("switch", { name: "Включён" }).click();
  await apply(page);
  const layers = (await domain(stand.url)).properties.mapProviders?.["google"]?.["layers"];
  expect(layers).toMatchObject({
    map: { enabled: false },
    hybrid: { enabled: true, name: "Снимок с улицами", zoomMax: 18 },
  });
  await expect(row(page, "Google Maps")).not.toContainText("выключен");
  await layer("Гибрид").getByRole("switch", { name: "Включён" }).click();
  await expect(row(page, "Google Maps")).toContainText("выключен");
});

test("карты: строка про океан исчезает при вводе широты — поле долготы стоит на месте", async ({ page, openApp }) => {
  // Внизу страницы оба поля центра видны: иначе браузер сам прокрутит её к полю
  await page.setViewportSize({ width: 1366, height: 800 });
  await openApp("#opt=maps");
  await page.locator(".xp-dom select").selectOption({ label: "Домен 2" });
  await add(page, "OpenStreetMap");
  const lon = page.getByLabel("Центр: долгота");
  // Вниз до упора: стала бы страница короче — поля уехали бы
  const toEnd = async () => {
    await page.evaluate("document.querySelector('.op-page').scrollTo(0, 1e6)");
    return (await lon.boundingBox())?.y;
  };
  await page.getByLabel("Центр: широта").focus();
  await expect(page.getByText("это океан")).toBeVisible();
  let last: number | undefined;
  await expect(async () => {
    const y = await toEnd();
    const same = y === last;
    last = y;
    expect(same).toBe(true);
  }).toPass({ intervals: [300] });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("55.79");
  await expect(page.getByText("это океан")).toBeHidden();
  // Прежняя строка сворачивалась .26 с
  await page.waitForTimeout(400);
  expect((await lon.boundingBox())?.y).toBe(last);
});

test("карты: удалить поставщика — вопрос с числом, «Вернуть», после «Применить» сервер стирает и ключ", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=maps");
  await row(page, "Google Maps").click();
  const remove = async () => {
    await page.getByRole("button", { name: "Удалить поставщика" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("Сервер сотрёт настройки и ключи API");
    await ask.getByRole("textbox").fill("1");
    await ask.getByRole("button", { name: "Удалить поставщика" }).click();
    await expect(row(page, "Google Maps")).toContainText("удалим");
  };
  await remove();
  expect((await domain(stand.url)).properties.mapProviders).toHaveProperty("google");
  await page.getByRole("button", { name: "Вернуть", exact: true }).click();
  await expect(page.getByText("Не применено")).toBeHidden();
  await remove();
  await apply(page);
  await expect(row(page, "Google Maps")).toBeHidden();
  const saved = await domain(stand.url);
  expect(Object.keys(saved.properties.mapProviders ?? {})).toEqual(["osm"]);
  expect(saved.secrets?.["mapGoogleKey"]).toBeFalsy();
});

test("карты: у доменов свои списки; «Не добавлять» и «Сбросить» ничего не пишут", async ({ page, openApp, stand }) => {
  await openApp("#opt=maps", "intellect-x");
  await page.getByLabel("Карты домена").selectOption({ label: "Домен 2" });
  await expect(list(page)).toContainText("Поставщиков карт пока нет");
  await add(page, "2ГИС");
  await page.getByRole("button", { name: "Не добавлять" }).click();
  await expect(list(page)).toContainText("Поставщиков карт пока нет");
  await expect(list(page)).toContainText("Чтобы показать карту со своего сервера, добавить OpenStreetMap");
  await add(page, "OpenStreetMap");
  await expect(page.getByLabel("Карты домена").locator("option:checked")).toContainText("Домен 2");
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(list(page)).toContainText("Поставщиков карт пока нет");
  expect((await domain(stand.url, "Домен 2")).properties.mapProviders).toBeUndefined();
});

test("карты: отказ сервера назван в окне плана и у поля поставщика, правки остаются", async ({ page, openApp }) => {
  await openApp("#opt=maps");
  await row(page, "OpenStreetMap").click();
  await page.route(/\/operations(\?|$)/, (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      json: {
        code: "VALIDATION_FAILED",
        message: "Порядок масштабов",
        field: "/items/0/patch/properties/mapProviders/osm",
        params: { reason: "zoomOrder" },
      },
    }),
  );
  await page.getByLabel("Масштаб при открытии").fill("8");
  await (await openPlan(page)).getByRole("button", { name: /^Применить/ }).click();
  await expect(planOf(page).getByRole("alert")).toContainText("Масштаб при открытии должен быть не меньше");
  // Причина — ссылка на поле
  await planOf(page).getByRole("alert").getByRole("button").click();
  await expect(planOf(page)).toBeHidden();
  await expect(foot(page)).toContainText("Не применено: 1 изменение");
  await expect(page.getByLabel("Масштаб при открытии")).toHaveValue("8");
  await expect(page.getByLabel("Масштаб при открытии")).toHaveAttribute("aria-invalid", "true");
});

test("карты: общий поиск находит поля поставщиков и открывает страницу", async ({ page, openApp }) => {
  await openApp("#opt=keep");
  await page.getByRole("combobox", { name: "Поиск" }).fill("слои google");
  await page.getByRole("option", { name: /Слои Google: карта, гибрид, спутник/ }).click();
  await expect(block(page, "Слой «Карта»")).toHaveClass(/set-flash/);
  // Поле есть не у каждого: открыт тот поставщик, у которого оно есть
  await page.getByRole("combobox", { name: "Поиск" }).fill("адрес карты");
  await page.getByRole("option", { name: /Адрес карты/ }).click();
  await expect(page.getByLabel("Адрес карты")).toBeVisible();
  await expect(block(page, "OpenStreetMap")).toHaveClass(/set-flash/);
  await expect(block(page, "OpenStreetMap")).not.toHaveClass(/set-flash/);
  await row(page, "Google Maps").click();
  await expect(page.getByLabel("Адрес карты")).toHaveCount(0);
  // Фильтр списка «Опций» ищет по тем же полям
  await expect(page.locator("#tree")).toContainText("Карты");
});

test("карты: в Axxon One нет Яндекса, 2ГИС и DaData; адреса поиска можно оставить пустыми", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=maps");
  await page.getByLabel("Карты домена").selectOption({ label: "Домен 2" });
  await page.getByRole("button", { name: "Добавить поставщика" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["OpenStreetMap", "Google Maps"]);
  await page.getByRole("menuitem", { name: "OpenStreetMap" }).click();
  await expect(page.getByLabel("Ключ API")).toBeVisible();
  await expect(page.getByLabel(/DaData/)).toHaveCount(0);
  const search = page.getByLabel("Адрес сервиса поиска");
  await expect(search).toHaveValue("");
  await expect(search).toHaveAccessibleDescription(/Пустое поле — обычный поиск OpenStreetMap/);
  await search.fill("maps.local");
  await expect(search).toHaveAccessibleDescription(/^Ввести адрес с http/);
  await search.fill("https://maps.local/search");
  await apply(page);
  const osm = async () => (await domain(stand.url, "Домен 2")).properties.mapProviders?.["osm"];
  expect(await osm()).toMatchObject({ geocodingUrl: "https://maps.local/search" });
  await search.fill("");
  await apply(page);
  expect(await osm()).toMatchObject({ geocodingUrl: "" });
});

test("карты: поставщик от прежней системы — пометка, соседа править можно, удаление стирает его с сервера", async ({
  page,
  stand,
}) => {
  const { units } = demo();
  const old = { yandex: { name: "Город" } };
  const fixturePatch = {
    units: units.map((u) =>
      u.kind === "domain" && u.name === "Домен 1"
        ? {
            ...u,
            properties: { ...u.properties, mapProviders: { ...u.properties.mapProviders, ...old } },
            secrets: { ...u.secrets, mapYandexKey: true },
          }
        : u,
    ),
  };
  await openPatched(page, stand.url, fixturePatch);
  await expect(row(page, "Город")).toContainText("не работает");
  await expect(row(page, "Город")).not.toContainText("выключен");
  await row(page, "OpenStreetMap").click();
  await page.getByLabel("Масштаб при открытии").fill("8");
  await apply(page);
  expect((await domain(stand.url)).properties.mapProviders).toMatchObject({ osm: { zoomDefault: 8 }, ...old });
  await row(page, "Город").click();
  const form = page.locator(".mp-form");
  await expect(form).toContainText("Система не поддерживает поставщика «Яндекс Карты»");
  await expect(form.getByRole("textbox")).toHaveCount(0);
  await form.getByRole("button", { name: "Удалить поставщика" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить поставщика" }).click();
  await apply(page);
  await expect(row(page, "Город")).toBeHidden();
  const saved = await domain(stand.url);
  expect(saved.properties.mapProviders).not.toHaveProperty("yandex");
  expect(saved.secrets?.["mapYandexKey"]).toBeFalsy();
});

test("карты: другой администратор удалил поставщика — набранный для него ключ на сервер не уходит", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=maps");
  await row(page, "Google Maps").click();
  await page.getByLabel("Ключ API").fill("TEST-google");
  await foreign(stand.url, { mapProviders: { google: null } });
  await expect(row(page, "Google Maps")).toBeHidden();
  // Правок больше нет: осталось бы «есть правки» — непонятно, о чём
  await expect(page.getByText("Не применено")).toBeHidden();
  await expect(page.getByLabel("Карты домена").locator("option:checked")).toHaveText("Домен 1");
  await page.getByLabel("Масштаб при открытии").fill("8");
  await apply(page);
  const saved = await domain(stand.url);
  expect(Object.keys(saved.properties.mapProviders ?? {})).toEqual(["osm"]);
  expect(saved.properties.mapProviders?.["osm"]).toMatchObject({ zoomDefault: 8 });
  expect(saved.secrets?.["mapGoogleKey"]).toBeFalsy();
});

test("карты: вернул прежнее значение — правки нет, и чужую правку она не откатит", async ({ page, openApp, stand }) => {
  await openApp("#opt=maps");
  await row(page, "OpenStreetMap").click();
  const on = block(page, "OpenStreetMap").getByRole("switch", { name: "Включён" });
  await on.click();
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  await expect(page.getByLabel("Карты домена").locator("option:checked")).toContainText("есть правки");
  await on.click();
  await expect(page.getByText("Не применено")).toBeHidden();
  await expect(page.getByLabel("Карты домена").locator("option:checked")).toHaveText("Домен 1");
  await foreign(stand.url, { mapProviders: { osm: { enabled: false } } });
  await expect(on).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Не применено")).toBeHidden();
});

test("карты: ключ — без пробелов по краям и не длиннее предела; «Убрать ключ» стирает его на сервере", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=maps");
  await row(page, "Google Maps").click();
  const key = page.getByLabel("Ключ API");
  await key.fill("x".repeat(501));
  await expect(key).toHaveAttribute("aria-invalid", "true");
  await expect(key).toHaveAccessibleDescription(/^Ввести ключ не длиннее 500 знаков/);
  await expect(row(page, "Google Maps")).toContainText("ошибка");
  await expect(showPlan(page)).toBeDisabled();
  await key.fill("  TEST-google ");
  const sent: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/operations(\?|$)/.test(r.url())) sent.push(r.postDataJSON());
  });
  await apply(page);
  expect(sent).toMatchObject([{ items: [{ patch: { properties: { mapGoogleKey: "TEST-google" } } }] }]);
  // Применённый ключ второй раз не уходит
  await block(page, "Google Maps").getByLabel("Название").fill("Google");
  await apply(page);
  expect(JSON.stringify(sent[1])).not.toContain("mapGoogleKey");
  await page.getByRole("button", { name: "Убрать ключ" }).click();
  await expect(key).toHaveAccessibleDescription(/^Сервер сотрёт ключ/);
  await apply(page);
  expect((await domain(stand.url)).secrets?.["mapGoogleKey"]).toBeFalsy();
});

test("карты: «Вернуть» после удаления возвращает и правки; уход из раздела их не теряет", async ({ page, openApp }) => {
  await openApp("#opt=maps");
  await row(page, "Google Maps").click();
  await page.getByLabel("Ключ API").fill("TEST-google");
  await block(page, "Слой «Карта»").getByLabel("Масштаб при открытии").fill("7");
  await removeNow(page);
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  await page.getByRole("button", { name: "Вернуть", exact: true }).click();
  await expect(page.getByText("Не применено: 2 изменения")).toBeVisible();
  await page.locator("#tree").getByRole("button", { name: "Время" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Время");
  // Вкладку с правками браузер без вопроса не закроет
  expect(await asksToLeave(page)).toBe(true);
  await page.locator("#tree").getByRole("button", { name: "Карты" }).click();
  await expect(block(page, "Слой «Карта»").getByLabel("Масштаб при открытии")).toHaveValue("7");
  await expect(page.getByLabel("Ключ API")).toHaveValue("TEST-google");
  await page.getByRole("button", { name: "Сбросить" }).click();
  expect(await asksToLeave(page)).toBe(false);
});

test("карты: отказ сервера по слою Google — у поля этого слоя", async ({ page, openApp }) => {
  await openApp("#opt=maps");
  await row(page, "Google Maps").click();
  await page.route(/\/operations(\?|$)/, (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      json: {
        code: "VALIDATION_FAILED",
        message: "Порядок масштабов",
        field: "/items/0/patch/properties/mapProviders/google/layers/hybrid",
        params: { reason: "zoomOrder" },
      },
    }),
  );
  await block(page, "Слой «Гибрид»").getByLabel("Масштаб при открытии").fill("8");
  await (await openPlan(page)).getByRole("button", { name: /^Применить/ }).click();
  await expect(planOf(page).getByRole("alert")).toContainText("Масштаб при открытии");
  await planOf(page).getByRole("alert").getByRole("button").click();
  const field = (name: string) => block(page, `Слой «${name}»`).getByLabel("Масштаб при открытии");
  await expect(field("Гибрид")).toHaveAttribute("aria-invalid", "true");
  await expect(field("Карта")).not.toHaveAttribute("aria-invalid", "true");
});

test("карты: правка домена закрыта — настройки видно, менять нельзя; без права на настройки страницы нет", async ({
  page,
  openApp,
  stand,
}) => {
  // Домен, у которого сервер закрыл правку вошедшему
  await page.route(/\/units\?.*implements=core\.domain/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: object[] };
    const items = body.items.map((u) => ({ ...u, denied: [{ ability: "edit", feature: "SETTINGS_SETUP" }] }));
    await route.fulfill({ response, json: { ...body, items } });
  });
  await openApp("#opt=maps");
  await row(page, "OpenStreetMap").click();
  await expect(page.getByLabel("Адрес карты")).toBeDisabled();
  await expect(page.getByLabel("Ключ API")).toBeDisabled();
  await expect(block(page, "OpenStreetMap").getByRole("switch", { name: "Включён" })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Добавить поставщика|Удалить поставщика|Убрать ключ/ })).toHaveCount(0);
  const url = page.url();
  await fetch(`${stand.url}/test/act-as`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "olga" }),
  });
  await page.goto("about:blank");
  await page.goto(url);
  await expect(page.locator("#tree").getByRole("button", { name: "Язык и формат" })).toBeVisible();
  await expect(list(page)).toHaveCount(0);
});

test("карты: система без списка поставщиков показывает прежние опции", async ({ page, stand }) => {
  const kinds = demo().kinds.map((k) => {
    if (k.kind !== "domain") return k;
    const properties = Object.fromEntries(
      Object.entries(k.schema.properties).filter(([name]) => name !== "mapProviders"),
    );
    return { ...k, schema: { ...k.schema, properties } };
  });
  await openPatched(page, stand.url, { kinds });
  await expect(page.getByLabel("Поставщик карт")).toBeVisible();
  await expect(page.getByLabel("Масштаб при открытии")).toBeVisible();
  await expect(list(page)).toHaveCount(0);
});

test("карты: у домена только прежняя настройка — страница называет её карту, новый поставщик её заменяет", async ({
  page,
  stand,
}) => {
  const units = demo().units.map((u) =>
    u.kind === "domain" && u.name === "Домен 2"
      ? { ...u, properties: { ...u.properties, map: { provider: "google" } } }
      : u,
  );
  await openPatched(page, stand.url, { units });
  await page.getByLabel("Карты домена").selectOption({ label: "Домен 2" });
  await expect(list(page)).toContainText("Клиент показывает карту из прежней настройки: «Google Maps»");
  await add(page, "OpenStreetMap");
  await expect(list(page)).not.toContainText("прежней настройки");
  await apply(page);
  // Прежнюю настройку консоль не трогает: клиент сам её не читает
  expect((await domain(stand.url, "Домен 2")).properties).toMatchObject({
    map: { provider: "google" },
    mapProviders: { osm: {} },
  });
});
