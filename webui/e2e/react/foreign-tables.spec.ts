import type { Page } from "@playwright/test";
import { create, edit, remove } from "../foreign.ts";
import { expect, test } from "../stand.ts";

// Таблицы «Устройства» открыты, а объекты заводит, переносит и удаляет кто-то другой: перезагрузка не нужна
test.use({ ui: "new" });
const id = (n: number) => `${String(n)}-0000-4000-8000-000000000000`;
const DOMAIN = id(10000001);
const OFFICE = id(20000001);
const SHOP = id(20000004);
/** Папка «Офис на Тверской»: в ней только папки */
const BUILDINGS = id(40000001);
/** «Котельная»: папка внутри неё, пустая */
const BOILER = id(40000015);
/** Камера «Цех — проход» и её папки */
const PASSAGE = id(30000151);
/** Между чтениями таблицы — пауза в 3 секунды */
const SOON = { timeout: 10_000 };

const camera = (name: string, serverId: string) => ({
  kind: "camera",
  name,
  domainId: DOMAIN,
  properties: { serverId, ip: "10.9.9.9", port: 80, vendor: "Axis", model: "M3106" },
});
const recorder = (name: string, serverId: string) => ({
  ...camera(name, serverId),
  kind: "ipsrv",
  properties: { serverId, subtype: "nvr", ip: "10.9.9.10", port: 80, vendor: "Dahua", model: "NVR4216-16P" },
});
const channel = (name: string, parentId: string, serverId: string) => ({
  kind: "camera",
  name,
  parentId,
  domainId: DOMAIN,
  properties: { serverId, videoChannel: 9 },
});
/** Строки таблицы с этим словом: на странице их помещается не больше десятка */
const finder = (page: Page) => {
  const rows = page.locator(".sc tbody tr");
  return async (text: string) => {
    await page.locator(".sc input:not([type=checkbox])").first().fill(text);
    return rows.filter({ hasText: text });
  };
};

test("устройства сервера: камеры правит кто-то другой — таблица верна без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${SHOP}&tab=cams`);
  const find = finder(page);
  await expect(await find("Цех — проход")).toHaveCount(1);

  // Камера уехала на другой сервер: сама она не изменилась на экране, и строки её здесь больше нет
  await edit(stand, PASSAGE, { properties: { serverId: OFFICE } });
  await expect(await find("Цех — проход")).toHaveCount(0, SOON);
  await create(stand, camera("Чужая камера", SHOP));
  await expect(await find("Чужая камера")).toHaveCount(1, SOON);
  // Кодек — у потока, а поток — отдельный объект
  await expect(await find("Чужая камера")).toContainText("Основной", SOON);
  // Камеру создали на другом сервере: о ней здесь узнают, только когда её переведут сюда
  const guest = await create(stand, camera("Камера-гость", OFFICE));
  await edit(stand, guest.uid, { properties: { serverId: SHOP } });
  await expect(await find("Камера-гость")).toContainText("Основной", SOON);
  // Канал стоит в регистраторе, а не прямо на сервере
  const { uid } = await create(stand, recorder("Чужой регистратор", SHOP));
  await create(stand, channel("Чужой канал", uid, SHOP));
  await expect(await find("Чужой канал")).toHaveCount(1, SOON);
});

test("устройства домена: оборудование правит кто-то другой — таблица верна без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  const find = finder(page);
  await expect(await find("Цех — проход")).toHaveCount(1);

  await create(stand, camera("Чужая камера", SHOP));
  await expect(await find("Чужая камера")).toHaveCount(1, SOON);
  const { uid } = await create(stand, recorder("Чужой регистратор", SHOP));
  await expect(await find("Чужой регистратор")).toHaveCount(1, SOON);
  await create(stand, channel("Чужой канал", uid, SHOP));
  await expect(await find("Чужой канал")).toHaveCount(1, SOON);
  // Строки не было на экране, когда камеру удалили
  await remove(stand, PASSAGE);
  await expect(await find("Цех — проход")).toHaveCount(0, SOON);
});

test("устройства домена, «СКУД»: объект завёл кто-то другой — он есть в таблице", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=cams`);
  await page.getByRole("radio", { name: /^СКУД/ }).click();
  const find = finder(page);
  await expect(await find("Контроллер этажа")).not.toHaveCount(0);
  await create(stand, {
    kind: "acfa_sensor",
    name: "Чужой датчик",
    parentId: id(30000083),
    domainId: DOMAIN,
    properties: {},
  });
  await expect(await find("Чужой датчик")).toHaveCount(1, SOON);
});

test("папка, устройства из всех подпапок: камеру положил в подпапку кто-то другой — она есть в таблице", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${BUILDINGS}&tab=gen`);
  await page.getByRole("checkbox", { name: "Устройства из всех подпапок" }).check();
  const find = finder(page);
  await expect(await find("Линия 1")).toHaveCount(1);

  // Подпапка пустая: ни одной её строки в таблице нет
  await create(stand, { ...camera("Чужая камера", SHOP), folders: [BOILER] });
  await expect(await find("Чужая камера")).toHaveCount(1, SOON);
  // Подпапки ещё не было, когда таблицу открыли
  const folder = await create(stand, {
    kind: "folder",
    name: "Чужая папка",
    parentId: BOILER,
    domainId: DOMAIN,
    properties: {},
  });
  await create(stand, { ...camera("Вторая камера", SHOP), folders: [folder.uid] });
  await expect(await find("Вторая камера")).toHaveCount(1, SOON);
  await edit(stand, id(30000152), { folders: [id(40000024)] });
  await expect(await find("Линия 1")).toHaveCount(0, SOON);
});

test("система без серверов, объекты из всех папок: кто-то другой удалил папку и завёл объект без папки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#node=orchestrator&tab=flds", "agents");
  await page.getByRole("checkbox", { name: "Устройства из всех папок" }).check();
  const find = finder(page);
  await expect(await find("Агент отчётов")).toContainText("в папке Аналитика");

  await remove(stand, "folder-analytics");
  await expect(await find("Агент отчётов")).toContainText("без папки", SOON);
  await create(stand, { kind: "agent.agent", name: "Чужой агент", domainId: "orchestrator", properties: {} });
  await expect(await find("Чужой агент")).toHaveCount(1, SOON);
});
