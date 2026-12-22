import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 185: «Опции» → «Карты» — несколько поставщиков карт у домена (mapProviders, профиль vms.domain.maps/1 1.2).
// Набор demo — Axxon One: OpenStreetMap и Google. Яндекс, 2ГИС и DaData объявляет набор intellect-x
test.use({ ui: "new" });

type Provider = Record<string, unknown>;
interface Domain {
  uid: string;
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
const row = (page: Page, name: string) => list(page).getByRole("button", { name: new RegExp(`^${name}`) });
// Подвал страницы: над ней бывает своя полоса с role=alert (целостность системы)
const foot = (page: Page) => page.locator(".xp-foot");
const add = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Добавить поставщика" }).click();
  await page.getByRole("menuitem", { name }).click();
};
const apply = async (page: Page) => {
  await page.getByRole("button", { name: "Применить" }).click();
  await expect(page.getByText("Не применено")).toBeHidden();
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
  // Новый поставщик — одна правка, сколько бы полей ни заполнили
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  await apply(page);
  await expect(page.getByText("Поставщики карт применены — «Домен 1»")).toBeVisible();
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

test("карты: ошибка масштаба — словами у своего поля, «Применить» закрыта, строка помечена", async ({
  page,
  openApp,
}) => {
  await openApp("#opt=maps");
  await row(page, "OpenStreetMap").click();
  await page.getByLabel("Масштаб — не меньше").fill("12");
  const initial = page.getByLabel("Масштаб при открытии");
  await expect(initial).toHaveAttribute("aria-invalid", "true");
  await expect(initial).toHaveAccessibleDescription(/^Ввести целое число от 12 до /);
  await expect(row(page, "OpenStreetMap")).toContainText("ошибка");
  await expect(foot(page).getByRole("alert")).toContainText("OpenStreetMap");
  await expect(page.getByRole("button", { name: "Применить" })).toBeDisabled();
  await initial.fill("13");
  await expect(row(page, "OpenStreetMap")).toContainText("изменён");
  await expect(page.getByRole("button", { name: "Применить" })).toBeEnabled();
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
  const layer = (name: string) => page.locator(".mp-form .card").filter({ hasText: `Слой «${name}»` });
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

test("карты: отказ сервера назван у поставщика и в подвале, правки остаются", async ({ page, openApp }) => {
  await openApp("#opt=maps");
  await row(page, "OpenStreetMap").click();
  await page.route(/\/operations(\?|$)/, (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      json: {
        code: "VALIDATION_FAILED",
        message: "Порядок масштабов",
        field: "/properties/mapProviders/osm",
        params: { reason: "zoomOrder" },
      },
    }),
  );
  await page.getByLabel("Масштаб при открытии").fill("8");
  await page.getByRole("button", { name: "Применить" }).click();
  await expect(foot(page).getByRole("alert")).toContainText(
    "OpenStreetMap: Масштаб при открытии должен быть не меньше",
  );
  await expect(page.getByLabel("Масштаб при открытии")).toHaveValue("8");
  await expect(page.getByLabel("Масштаб при открытии")).toHaveAttribute("aria-invalid", "true");
});

test("карты: общий поиск находит поля поставщиков и открывает страницу", async ({ page, openApp }) => {
  await openApp("#opt=keep");
  await page.getByRole("combobox", { name: "Поиск" }).fill("слои google");
  await page.getByRole("option", { name: /Слои Google: карта, гибрид, спутник/ }).click();
  await expect(list(page)).toBeVisible();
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
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { units } = JSON.parse(readFileSync(file, "utf8")) as { units: (Domain & { kind: string })[] };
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
  const res = await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch }),
  });
  expect(res.ok).toBe(true);
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#opt=maps`);
  await expect(row(page, "Город")).toContainText("не поддерживается");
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
