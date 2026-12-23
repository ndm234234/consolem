import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Ошибки создания объектов, которые нашёл сценарий Ц-4 (docs/tests-reorg.md, 10.6, таблица «Где (Ц-4, часть 3)»)
test.use({ ui: "new" });

const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const DOMAIN = id(10000001);
const SERVER = id(20000007);
const CAMERA = id(30000121);

interface Unit {
  uid: string;
  kind: string;
  name: string;
  parentId: string | null;
  version: string;
  properties: Record<string, unknown>;
}
const units = async (url: string, query: string) =>
  ((await (await fetch(`${url}/units?${query}`)).json()) as { items: Unit[] }).items;
const wizard = (page: Page) => page.getByRole("dialog");
const next = (page: Page) => wizard(page).getByRole("button", { name: "Далее", exact: true });
const folder = (page: Page) => wizard(page).getByLabel("Папка на диске");

/** Мастер хранилища до шага «Первый том». */
async function toVolume(page: Page, name: string, storage: "Блочное" | "Объектное") {
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  await next(page).click();
  await wizard(page).getByLabel("Имя", { exact: true }).fill(name);
  await wizard(page).getByRole("combobox", { name: "Тип хранения" }).selectOption({ label: storage });
  await next(page).click();
  await expect(wizard(page).getByLabel("Диск", { exact: true })).toHaveValue(/./);
}
async function create(page: Page) {
  await next(page).click();
  await wizard(page).getByRole("button", { name: "Создать хранилище" }).click();
  await expect(wizard(page)).toHaveCount(0);
  // Консоль открыла новое хранилище: к серверу — по пути над карточкой
  await up(page, /Сервер — Парковка$/);
  await page.getByRole("main").getByRole("button", { name: "Хранилище и запись", exact: true }).click();
}
/** Шаг вверх по пути над карточкой. */
const up = (page: Page, name: RegExp) =>
  page.getByRole("navigation", { name: "Путь к объекту" }).getByRole("button", { name }).click();
async function volumeOf(url: string, name: string) {
  const archive = (await units(url, `implements=vms.archive/1&parentId=${SERVER}`)).find((a) => a.name === name);
  const [volume] = await units(url, `parentId=${archive?.uid ?? ""}`);
  return { archive: archive?.uid ?? "", version: archive?.version ?? "", ...volume?.properties };
}

test("два объектных хранилища подряд: у второго своя папка, занятую мастер называет занятой", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await toVolume(page, "Первое", "Объектное");
  const first = await folder(page).inputValue();
  expect(first).toMatch(/^[A-Z]:\\AxxonArchive\\Axxon$/);
  await create(page);

  await toVolume(page, "Второе", "Объектное");
  await expect(folder(page)).toHaveValue(`${first}-2`);
  // Та же папка в другой записи
  await folder(page).fill(`${first.toLowerCase()}\\`);
  await expect(wizard(page).getByText("В этой папке уже есть том хранилища «Первое».")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await folder(page).fill(`${first}-2`);
  await create(page);
  expect(await volumeOf(stand.url, "Первое")).toMatchObject({ mode: "dir", dir: first });
  expect(await volumeOf(stand.url, "Второе")).toMatchObject({ mode: "dir", dir: `${first}-2` });
});

test("два блочных хранилища файлом на одном диске: у каждого свой файл", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  for (const name of ["Первое", "Второе"]) {
    await toVolume(page, name, "Блочное");
    await wizard(page).getByLabel("Диск", { exact: true }).selectOption("F:");
    await wizard(page).getByLabel("Размещение", { exact: true }).selectOption("file");
    await expect(folder(page)).toHaveValue("F:\\Axxon");
    await create(page);
  }
  expect(await volumeOf(stand.url, "Первое")).toMatchObject({ mode: "file", dir: "F:\\Axxon", file: "Axxon.afs" });
  expect(await volumeOf(stand.url, "Второе")).toMatchObject({ mode: "file", dir: "F:\\Axxon", file: "Axxon-2.afs" });
});

test("блочный том файлом: другой диск — тот же способ и размер, а не раздел на весь диск", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await toVolume(page, "Файлом", "Блочное");
  const field = (name: string) => wizard(page).getByLabel(name, { exact: true });
  await field("Размещение").selectOption("file");
  await field("Диск").selectOption("F:");
  await expect(field("Размещение")).toHaveValue("file");
  await expect(folder(page)).toHaveValue("F:\\Axxon");
  // Папка, которую ввёл человек, переходит на новый диск
  await folder(page).fill("F:\\Записи");
  await field("Диск").selectOption("D:");
  await expect(field("Размещение")).toHaveValue("file");
  await expect(folder(page)).toHaveValue("D:\\Записи");
});

test("сервер не ответил, есть ли в папке записи: мастер говорит об этом и пускает дальше", async ({
  page,
  openApp,
}) => {
  await page.route("**/actions/findVolumes", (route) =>
    route.fulfill({ status: 503, json: { code: "SERVER_OFFLINE", message: "Сервер без связи" } }),
  );
  await openApp(`#node=${SERVER}&tab=disk`);
  await toVolume(page, "Без ответа", "Объектное");
  await expect(wizard(page).getByText("Сервер не ответил, есть ли в этой папке записи.")).toBeVisible();
  await expect(next(page)).toBeEnabled();
});

test("два созданных тома в одной папке: карточка без правки ошибки не показывает", async ({ page, openApp, stand }) => {
  await openApp();
  const child = {
    kind: "volume",
    name: "D:\\Одна",
    properties: { disk: "D:", mode: "dir", dir: "D:\\Одна", sizeBytes: 2e9 },
  };
  const item = (name: string) => ({
    kind: "archive.local",
    name,
    parentId: SERVER,
    properties: { storage: "object", encrypted: false, retentionDays: 30, provider: null },
    children: [child],
  });
  const answer = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [item("Первое"), item("Второе")] }),
  });
  expect(((await answer.json()) as { failed: unknown[] }).failed).toEqual([]);
  const [first] = await units(stand.url, `kind=volume&parentId=${(await volumeOf(stand.url, "Первое")).archive}`);
  await page.goto(new URL(`#node=${first?.uid ?? ""}`, page.url()).href);
  const dir = page.getByRole("main").getByLabel("Папка на диске");
  await expect(dir).toHaveValue("D:\\Одна");
  const taken = page.getByText("В этой папке уже есть том хранилища «Второе».");
  await expect(taken).toHaveCount(0);
  await dir.fill("D:\\Другая");
  await dir.fill("D:\\Одна\\");
  await expect(taken).toHaveCount(0);
});

test("от хранилища остались записи: новое в их папку не встаёт", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await toVolume(page, "Прежнее", "Объектное");
  const first = await folder(page).inputValue();
  await create(page);
  const { archive, version } = await volumeOf(stand.url, "Прежнее");
  const gone = await fetch(`${stand.url}/units/${archive}?keepFiles=true`, {
    method: "DELETE",
    headers: { "If-Match": `"${version}"` },
  });
  expect(gone.ok, await gone.text()).toBe(true);

  await toVolume(page, "Новое", "Объектное");
  await expect(folder(page)).toHaveValue(`${first}-2`);
  await folder(page).fill(first);
  await expect(wizard(page).getByText("В этой папке лежат записи хранилища «Прежнее».")).toBeVisible();
  await expect(next(page)).toBeDisabled();
});

test("под камерой создают объект вида, которого консоль не знает: кнопкой карточки и из меню", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}`);
  const main = page.getByRole("main");
  const fill = async (name: string, slot: string) => {
    const kinds = wizard(page).getByLabel("Вид", { exact: true });
    // Свои кнопки есть у потока и единицы СКУД: здесь только виды без мастера
    await expect(kinds.locator("option")).toHaveText(["Строка таблицы (пример w2c)"]);
    await wizard(page).getByLabel("Имя", { exact: true }).fill(name);
    await wizard(page).getByLabel("Номер").fill(slot);
    await wizard(page).getByLabel("Тип *").selectOption({ label: "Звук" });
    await wizard(page).getByRole("button", { name: "Создать", exact: true }).click();
    await expect(wizard(page)).toHaveCount(0);
    await expect
      .poll(async () => (await units(stand.url, `kind=w2c.example/rows&parentId=${CAMERA}`)).map((u) => u.name))
      .toContain(name);
  };
  await main.getByRole("button", { name: "Объект", exact: true }).click();
  await fill("Строка с карточки", "14");
  await up(page, /Ворота №1$/);
  await main.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Добавить объект" }).click();
  await fill("Строка из меню", "15");
});

test("мастер устройств: «Устройство ACFA» предлагает производителей из схемы, своё значение остаётся", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DOMAIN}`);
  await page.getByRole("main").getByRole("button", { name: "Добавить устройства", exact: true }).click();
  const box = wizard(page);
  await box.getByRole("tab", { name: "По адресу" }).click();
  await box.getByLabel("Тип устройства").selectOption("acfa");
  const vendor = box.getByLabel("Производитель", { exact: true });
  // Производителя выбирает человек: консоль первого из списка не подставляет
  await expect(vendor).toHaveValue("");
  await vendor.click();
  await expect(page.getByRole("option")).toHaveText(["ACFA", "FaceID", "MQTT", "OPC DA", "Parsec", "RISCO"]);
  await page.getByRole("option", { name: "RISCO" }).click();
  await expect(box.getByLabel("Модель", { exact: true })).toHaveValue("LightSYS");
  await vendor.fill("Свой контроллер");
  await vendor.press("Enter");
  await expect(vendor).toHaveValue("Свой контроллер");
});
