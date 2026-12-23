import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// «Куда пишут камеры» (прототип 183): одна таблица у сервера в двух срезах и у хранилища
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const SERVER = id(20000001);
const OFFICE = id(50000001);
const NAS = id(50000009);
const BACKUP = id(50000024);
const HALL = id(30000048);
const CAMERA = id(30000013);
const NAME = "Главный вход";

interface Read {
  uid: string;
  name: string;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Read;
const apply = async (page: Page, n: number) => {
  await page.getByRole("button", { name: `Показать план (${n})` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Применить (${n})` })
    .click();
};
const box = (page: Page, name: string) => page.getByRole("main").getByRole("combobox", { name, exact: true });
const row = (page: Page, name: string) => page.locator(".srv-cam").filter({ hasText: name }).first();

test("перенос: меняется хранилище, режим, срок и поток остаются", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const before = (await read(stand.url, CAMERA)).properties;
  await box(page, `Хранилище: ${NAME}`).selectOption({ label: "Сетевое хранилище — NAS" });
  await expect(page.getByText("Сейчас пишет в «Хранилище — Офис».")).toBeVisible();
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, CAMERA)).properties["archiveId"]).toBe(NAS);
  const after = (await read(stand.url, CAMERA)).properties;
  for (const key of ["recordMode", "retentionDays", "stream", "preRecordSec"]) expect(after[key]).toEqual(before[key]);
});

test("«Не пишет», затем прежнее хранилище — правки нет", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const home = box(page, `Хранилище: ${NAME}`);
  await home.selectOption({ label: "Не пишет" });
  await expect(page.getByRole("button", { name: /^Показать план/ })).toBeVisible();
  await home.selectOption({ label: "Хранилище — Офис" });
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("отмеченные камеры получают хранилище одним действием", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await page.getByRole("button", { name: /^Не пишут/ }).click();
  const cams = page.locator(".srv-cam");
  await expect(cams).toHaveCount(2);
  // «Обрыв потока — писать соседнюю» выключено: запись оно не запускает (проход за человека)
  await expect(cams.getByText("Запись запускает")).toHaveCount(0);
  const uids: string[] = [];
  for (const cam of await cams.all()) uids.push((await cam.locator("tr").first().getAttribute("data-unit")) ?? "");
  await page.getByRole("columnheader").getByRole("checkbox").check();
  await page.locator(".lan-sel").getByLabel("Хранилище", { exact: true }).selectOption({ label: "Хранилище — Офис" });
  await apply(page, 4);
  for (const uid of uids)
    await expect.poll(async () => (await read(stand.url, uid)).properties["archiveId"]).toBe(OFFICE);
});

test("второе хранилище со своим режимом и сроком", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await page.getByRole("button", { name: `Добавить хранилище: ${NAME}` }).click();
  await box(page, `Добавить хранилище: ${NAME}`).selectOption({ label: "Резерв на сбой — Офис" });
  await expect(row(page, NAME).locator("tr")).toHaveCount(2);
  await page.getByLabel(`Срок в «Резерв на сбой — Офис», дней: ${NAME}`).fill("3");
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect
    .poll(async () => (await read(stand.url, CAMERA)).properties)
    .toMatchObject({ archiveId: OFFICE, extraArchives: [{ archiveId: BACKUP, retentionDays: 3 }] });
});

test("«Только по правилу»: хранилище остаётся, «Создать правило» берёт камеру и хранилище", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await box(page, "Режим записи в «Хранилище — Офис»: Коридор 1").selectOption({ label: "Только по правилу" });
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, HALL)).properties["recordMode"]).toBe("none");
  expect((await read(stand.url, HALL)).properties["archiveId"]).toBe(OFFICE);
  // Привязанная камера — не среди тех, кто не пишет
  await expect(page.getByRole("button", { name: /^Не пишут/ })).toContainText("2");
  await row(page, "Коридор 1").getByRole("button", { name: "Создать правило" }).click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await expect(wizard).toContainText("«Записывать · Коридор 1");
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard
    .getByRole("button", { name: /^(Далее|Создать|Готово)/ })
    .last()
    .click();
  await expect(page.locator("option:checked", { hasText: "Хранилище — Офис" })).toHaveCount(1);
});

for (const [where, hash] of [
  ["«Оборудование»", `#node=${SERVER}&tab=disk`],
  ["срез «Хранилища»", `#node=${SERVER}&slice=arch&tab=stor`],
] as const)
  test(`сервер, ${where}: таблица камер, под ней свёрнутые диски`, async ({ page, openApp }) => {
    await openApp(hash);
    await expect(page.getByText("Куда пишут камеры", { exact: true })).toBeVisible();
    await expect(page.locator(".srv-cam")).toHaveCount(10);
    const fold = page.getByRole("button", { name: /^Диски сервера/ });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(fold).toContainText("Свободно 48,8 ТБ из 128,3 ТБ");
    await expect(page.locator("main section.card").last()).toHaveClass(/sdk/);
  });

test("хранилище, «Устройства»: та же таблица, сначала — кто пишет сюда", async ({ page, openApp }) => {
  await openApp(`#node=${BACKUP}&tab=cams`);
  await expect(page.getByRole("button", { name: /^Пишут сюда/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".srv-cam")).toHaveCount(1);
  await expect(box(page, "Режим записи в «Резерв на сбой — Офис»: Переговорная")).toBeVisible();
});

test("поиск не сбрасывает фильтр сетевого хранилища", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const nas = page.getByRole("button", { name: /^Сетевое хранилище — NAS/ });
  await nas.click();
  await page.getByRole("main").getByPlaceholder("Имя, IP, MAC, производитель, модель…").fill("такой камеры нет");
  await expect(page.locator(".srv-cam")).toHaveCount(0);
  await expect(nas).toHaveAttribute("aria-pressed", "true");
});

test("после выбора хранилища фокус остаётся в списке", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const home = box(page, `Хранилище: ${NAME}`);
  await home.focus();
  await home.selectOption({ label: "Сетевое хранилище — NAS" });
  await expect(home).toBeFocused();
});

test("«Только по правилу»: камеру уже пишет чужое правило — своё всё равно создают отсюда", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await box(page, `Режим записи в «Хранилище — Офис»: ${NAME}`).selectOption({ label: "Только по правилу" });
  await expect(row(page, NAME)).toContainText("«Охрана входа ночью»");
  await expect(row(page, NAME).getByRole("button", { name: "Создать правило" })).toBeVisible();
});

test("хранилище, «Нет в системе»: камера из сети — в план с этим хранилищем", async ({ page, openApp, stand }) => {
  await openApp(`#node=${OFFICE}`);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Нет в системе [1-9]/ }).click({ timeout: 20_000 });
  const found = main.locator(".lan-net").filter({ has: page.getByLabel("Имя пользователя") });
  await expect(found.first()).toBeVisible();
  await expect(main.locator(".srv-cam")).toHaveCount(0);
  // Поиск ещё идёт, и порядок строк меняется: камеру узнаём по адресу
  const ip = await found.first().getByRole("link").first().innerText();
  const camera = found.filter({ has: page.getByRole("link", { name: ip, exact: true }) });
  await expect(camera).toContainText("Хранилище — Офис");
  await camera.getByRole("button", { name: "В план", exact: true }).click();
  await expect(camera.getByText("В плане", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: /^Добавить \d+ устройств/ }).click();
  // Вопрос о предупреждениях плана: пароля нет
  await page.getByRole("button", { name: /^Добавить \d+$/ }).click();
  const added = async () => {
    const res = await fetch(`${stand.url}/units?q=${encodeURIComponent(ip)}&implements=vms.camera/1`);
    return ((await res.json()) as { items: Read[] }).items.find((u) => u.properties["ip"] === ip)?.properties;
  };
  await expect.poll(added).toMatchObject({ archiveId: OFFICE });
});

test("хранилище: камера без сервера получает его вместе с хранилищем; камера регистратора — с его адресом", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const properties = { ip: "192.0.2.77", port: 80, vendor: "Axis", model: "P3245-LV" };
  const made = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ kind: "camera", name: "Камера без сервера", domainId: id(10000001), properties }],
    }),
  });
  expect(made.ok, await made.text()).toBe(true);
  const find = async () => {
    const res = await fetch(`${stand.url}/units?q=${encodeURIComponent("Камера без сервера")}&implements=vms.camera/1`);
    return ((await res.json()) as { items: Read[] }).items[0]?.properties;
  };
  await expect.poll(find).toBeDefined();
  expect((await find())?.["serverId"] ?? null).toBeNull();

  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${OFFICE}`);
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Все \d+$/ })
    .click();
  const search = page.getByRole("main").getByPlaceholder("Имя, IP, MAC, производитель, модель…");
  await search.fill("192.168.1.100");
  await expect(row(page, "Коридор 1")).toContainText("Dahua NVR · 192.168.1.100");
  await expect(page.locator(".srv-cam").filter({ hasNotText: "Dahua NVR" })).toHaveCount(0);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Сохранить в CSV" }).click();
  const table = (await readFile(await (await saved).path(), "utf8")).trim().split(/\r?\n/);
  expect(table).toHaveLength((await page.locator(".srv-cam").count()) + 1);
  expect(table.find((line) => line.includes("Коридор 1"))).toContain("Хранилище — Офис");

  await search.fill("192.0.2.77");
  await box(page, "Хранилище: Камера без сервера").selectOption({ label: "Хранилище — Офис" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect.poll(find).toMatchObject({ archiveId: OFFICE, serverId: SERVER });
});
