import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Домен, сервер и службы: расхождения со старой консолью, которые нашёл обходчик двух консолей
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const DOMAIN = id(10000001);
const SERVER = id(20000001);
const EMAIL = id(30000009);
const showPlan = async (page: Page) => {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  return page.getByRole("dialog");
};

test("домен: «Папок» открывает вкладку «Папки»", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page
    .locator("main")
    .getByRole("button", { name: /^Папок/ })
    .first()
    .click();
  await expect(page.locator("main").getByText(/^\d+ папок$/)).toBeVisible();
});

test("сервер, «Веб»: в плане — «Веб-сервер: Порт HTTP»", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=web`);
  await page.getByLabel("Порт HTTP", { exact: true }).fill("8080");
  const plan = await showPlan(page);
  await expect(plan.getByText("Веб-сервер: Порт HTTP")).toBeVisible();
});

test("сервер: уровень журнала — было и станет в плане, «Отменить» после применения нет", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=gen`);
  await page.getByLabel("Уровень журнала").selectOption("ERROR");
  const plan = await showPlan(page);
  const row = plan.getByRole("row").filter({ hasText: "Уровень журнала до перезапуска" });
  await expect(row).toContainText("INFO");
  await expect(row).toContainText("ERROR");
  await expect(plan.getByText("«Отменить» после применения нет")).toBeVisible();
});

test("email, «Применить к другим»: «без SMTP-сервера», поиск без воронки", async ({ page, openApp }) => {
  await openApp(`#node=${EMAIL}&tab=gen`);
  await page
    .locator("main")
    .getByRole("button", { name: /^Применить к другим/ })
    .first()
    .click();
  const copy = page.getByRole("dialog");
  await expect(copy).toContainText("без SMTP-сервера");
  await copy.getByRole("checkbox", { name: /^SMTP/ }).check();
  await copy.getByRole("button", { name: "Далее" }).click();
  // Оба получателя на одном сервере: выбирать не из чего — воронки нет
  await expect(copy.getByRole("button", { name: /^Фильтр списка/ })).toHaveCount(0);
  await copy.getByRole("searchbox").or(copy.getByRole("textbox")).first().fill("нет такого");
  await expect(copy.getByText("Ничего не найдено")).toBeVisible();
});

test("домен, «Устройства»: состояние по связи — сервер без связи «нет сигнала», лицензия превышена — «работает»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Фильтр списка/ }).click();
  await main.getByRole("button", { name: /^нет сигнала/ }).click();
  await main.locator("select").filter({ hasText: "200" }).first().selectOption("200");
  await expect(main.getByText("Склады/Сервер — КПП").first()).toBeVisible();
  await expect(main.getByText("Переговорная", { exact: true })).toHaveCount(0);
});

test("большой домен, «Устройства»: читает страницами, «Прочитать ещё» добавляет, поиск находит непрочитанное", async ({
  page,
  openApp,
  stand,
}) => {
  const list = async (query: string) =>
    (await (await fetch(`${stand.url}/units?${query}`)).json()) as {
      items: { uid: string; name: string }[];
      nextCursor?: string;
    };
  const reads: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/units" && url.searchParams.get("implements") === "vms.camera/1") reads.push(url.search);
  });
  await openApp(`#node=${DOMAIN}&tab=cams`, "large");
  const main = page.getByRole("main");
  const all = main.getByRole("button", { name: /^все \d+\+$/ });
  await expect(main.getByText("В домене больше устройств, чем прочитано.")).toBeVisible();
  await main.getByRole("button", { name: /^Фильтр списка/ }).click();
  expect(reads).toHaveLength(1);
  const before = Number((await all.textContent())?.replace(/\D/g, ""));
  await main.getByRole("button", { name: "Прочитать ещё" }).click();
  await expect(all).toHaveText(new RegExp(`${before + 250}\\+$`));
  expect(reads).toHaveLength(2);

  // Камера, которой среди прочитанных нет: её находит сервер
  let last = await list(`domainId=${DOMAIN}&implements=vms.camera%2F1&limit=1000`);
  last = await list(`domainId=${DOMAIN}&implements=vms.camera%2F1&limit=1000&cursor=${last.nextCursor ?? ""}`);
  const name = last.items.at(-1)?.name ?? "";
  expect(name).toMatch(/^Камера /);
  const search = main.getByPlaceholder("Имя, IP, MAC, производитель, модель…");
  const number = name.replace("Камера ", "");
  // Слова в любом порядке и в другой раскладке, как у прочитанных
  for (const q of [name, `${number} Камера`, `rfvthf ${number}`]) {
    await search.fill(q);
    await expect(main.getByRole("row").filter({ hasText: name })).toHaveCount(1);
    await search.fill("");
    await expect(main.getByRole("row").filter({ hasText: name })).toHaveCount(0);
  }

  // Частое слово рядом с редким: ответ полный, а не «пока»
  await search.fill("Камера склад");
  await expect(main.getByText("Поиск проверил все устройства домена")).toBeVisible();
  await expect(main.getByText("Пока ничего не найдено")).toHaveCount(0);
  // Одно частое слово: поиск идёт страницами, и его можно продолжить
  await search.fill("Камера");
  await expect(main.getByText("Поиск проверил не все устройства домена.")).toBeVisible();
  const foundAtFirst = Number((await all.textContent())?.replace(/\D/g, ""));
  await main.getByRole("button", { name: "Искать дальше" }).click();
  await expect.poll(async () => Number((await all.textContent())?.replace(/\D/g, ""))).toBeGreaterThan(foundAtFirst);
  await search.fill("");

  // Отказ виден, и чтение можно повторить
  await page.route(/\/units\?.*cursor=/, (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      body: JSON.stringify({ status: 422, code: "INVALID_CURSOR", title: "Курсор просрочен" }),
    }),
  );
  await main.getByRole("button", { name: "Прочитать ещё" }).click();
  await expect(main.getByRole("alert")).toBeVisible();
  await page.unroute(/\/units\?.*cursor=/);
  await main.getByRole("alert").getByRole("button").click();
  await expect(main.getByText("В домене больше устройств, чем прочитано.")).toBeVisible();
});

test("домен прочитан не весь: находка с адресом непрочитанной камеры не предлагается как новая, и при поиске тоже", async ({
  page,
  openApp,
  stand,
}) => {
  const answer = await fetch(`${stand.url}/units?domainId=${DOMAIN}&implements=vms.camera%2F1&limit=1000`);
  const cameras = ((await answer.json()) as { items: { uid: string; properties: { ip?: string } }[] }).items;
  const unread = cameras.find(
    (c) => c.properties.ip && cameras.filter((x) => x.properties.ip === c.properties.ip).length === 1,
  );
  const candidate = { type: "camera", port: 80, mac: "", vendor: "Находка", model: "M1", support: "ok" };
  await page.route(/\/units\/[^/]+\/discovery(\?|$)/, (route) =>
    route.fulfill({
      json: {
        domainId: DOMAIN,
        state: "done",
        progress: 100,
        startedAt: null,
        finishedAt: null,
        ipScanMax: 1024,
        candidates: [
          { ...candidate, id: "known", name: "Находка известная", ip: unread?.properties.ip },
          { ...candidate, id: "new", name: "Находка новая", ip: "203.0.113.7" },
        ],
      },
    }),
  );
  // Первая страница камер полная, курсор живой, а одной камеры на ней нет
  const read = cameras.filter((c) => c !== unread);
  const extra = Array.from({ length: 250 - read.length }, (_, n) => ({
    ...read[0],
    uid: id(99000000 + n),
    properties: {},
  }));
  await page.route(/\/units\?/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("implements") !== "vms.camera/1" || params.get("limit") !== "250" || params.has("q"))
      return route.fallback();
    return route.fulfill({ json: { items: [...read, ...extra], nextCursor: "more" } });
  });
  await openApp(`#node=${DOMAIN}&tab=cams`);
  const main = page.getByRole("main");
  const rows = main.getByRole("row");
  await expect(main.getByText("В домене больше устройств, чем прочитано.")).toBeVisible();
  // Найденное стоит после устройств системы: фильтр «Нет в системе» оставляет только его
  await main.getByRole("button", { name: /^Фильтр списка/ }).click();
  await main.getByRole("button", { name: /^Нет в системе/ }).click();
  await expect(rows.filter({ hasText: "203.0.113.7" })).toHaveCount(1);
  await expect(rows.filter({ hasText: unread?.properties.ip ?? "—" })).toHaveCount(0);
  await main.getByPlaceholder("Имя, IP, MAC, производитель, модель…").fill("Находка");
  await expect(rows.filter({ hasText: "203.0.113.7" })).toHaveCount(1);
  await page.waitForTimeout(1000);
  await expect(rows.filter({ hasText: unread?.properties.ip ?? "—" })).toHaveCount(0);
});

test("найденное устройство, «Производитель»: текущий первым, без драйверов кассы и ACFA — как в старой", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${id(20000002)}&tab=disk`);
  await page
    .getByRole("button", { name: /^Добавить устройства/ })
    .first()
    .click();
  const vendor = page.getByRole("dialog").getByLabel("Производитель", { exact: true }).first();
  await expect(vendor).toHaveValue("Hikvision");
  await vendor.click();
  const list = page.getByRole("listbox");
  await expect(list.getByRole("option").first()).toHaveText("Hikvision");
  await expect(list.getByRole("option", { name: "Commax", exact: true })).toHaveCount(0);
  await expect(page.getByText("Показаны первые 100 из 343: уточните запрос")).toBeVisible();
});
