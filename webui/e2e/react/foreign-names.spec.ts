import { edit } from "../foreign.ts";
import { expect, test } from "../stand.ts";

// Объект на экране не меняли, а сервер, папку, хранилище или камеру, которые он называет, переименовал кто-то другой
test.use({ ui: "new" });
const id = (n: number) => `${String(n)}-0000-4000-8000-000000000000`;
const DOMAIN = id(10000001);
const SHOP = id(20000004);
/** «Цех»: папка в «Офисе на Тверской», её камеры — на сервере SHOP */
const OFFICE = id(40000001);
const WORKSHOP = id(40000006);
/** «Главный вход»: камера, пишет в «Хранилище — Офис» */
const CAMERA = id(30000013);
/** «Датчик двери» и «Детектор движения» той же камеры */
const SENSOR = id(30000015);
const DETECTOR = id(30000016);
/** Замок и камера, которая на него смотрит */
const LOCK = id(30000102);
/** Между чтениями имён — пауза в 3 секунды */
const SOON = { timeout: 10_000 };
interface Linked {
  properties: { archiveId: string; cameras: string[] };
}

test("папка: сервер и папку выше переименовал кто-то другой — столбец и путь верны без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${WORKSHOP}`);
  await page.locator(".sc input:not([type=checkbox])").first().fill("Цех — проход");
  const row = page.locator(".sc tbody tr").filter({ hasText: "Цех — проход" });
  await expect(row).toContainText("Центр/Сервер — Цех");
  await edit(stand, SHOP, { name: "Чужой сервер" });
  await expect(row).toContainText("Чужой сервер", SOON);

  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await expect(path).toContainText("Офис на Тверской");
  await edit(stand, OFFICE, { name: "Чужая папка" });
  await edit(stand, DOMAIN, { name: "Чужой домен" });
  await expect(path).toContainText("Чужая папка", SOON);
  await expect(path).toContainText("Чужой домен", SOON);
});

test("поиск в дереве: папку над найденным переименовал кто-то другой — строка верна без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DOMAIN}`);
  await page.getByRole("combobox", { name: "Поиск" }).fill("Цех — проход");
  const tree = page.getByRole("tree");
  await expect(tree.getByRole("treeitem", { name: "Цех — проход" }).first()).toBeVisible();
  await expect(tree.getByRole("treeitem", { name: "Офис на Тверской" })).toBeVisible();
  await edit(stand, OFFICE, { name: "Чужая папка" });
  await expect(tree.getByRole("treeitem", { name: "Чужая папка" })).toBeVisible(SOON);
  await expect(tree.getByRole("treeitem", { name: "Цех — проход" }).first()).toBeVisible();
});

test("запись камеры: хранилище переименовал кто-то другой — имя верно без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const card = page.locator(".sc");
  await expect(card).toContainText("Хранилище — Офис");
  const { properties } = (await (await fetch(`${stand.url}/units/${CAMERA}`)).json()) as Linked;
  await edit(stand, properties.archiveId, { name: "Чужое хранилище" });
  await expect(card).toContainText("Чужое хранилище", SOON);
});

test("замок: камеру, которой нет на экране, переименовал кто-то другой — имя верно без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  const { properties } = (await (await fetch(`${stand.url}/units/${LOCK}`)).json()) as Linked;
  const camera = properties.cameras[0] ?? "";
  const { name } = (await (await fetch(`${stand.url}/units/${camera}`)).json()) as { name: string };
  // О камере сервер пишет только тем, кто её наблюдает: консоль просит об этом ради имени
  const watched = page.waitForResponse(
    (r) => r.url().endsWith("/watch") && (r.request().postData() ?? "").includes(camera),
  );
  await openApp(`#node=${LOCK}&tab=gen`);
  await expect(page.locator(".sc").getByText(name, { exact: true }).first()).toBeVisible();
  await watched;
  await edit(stand, camera, { name: "Чужая камера" });
  await expect(page.locator(".sc").getByText("Чужая камера", { exact: true }).first()).toBeVisible(SOON);
});

test("датчик: его камеру переименовал кто-то другой — выбор в поле верен без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${SENSOR}`);
  const chosen = page.locator(".sc select").filter({ hasText: "Коридор 3" }).locator("option:checked");
  await expect(chosen).toContainText("Главный вход");
  await edit(stand, CAMERA, { name: "Чужая камера" });
  await expect(chosen).toContainText("Чужая камера", SOON);
});

test("детектор: камеры нет в открытом дереве, её переименовал кто-то другой — путь верен без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DETECTOR}`);
  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await expect(path).toContainText("Главный вход");
  const camera = page.getByRole("treeitem", { name: "Отметить «Главный вход»" });
  await expect(camera.first()).toBeVisible();
  await page.getByRole("button", { name: "Свернуть всё" }).click();
  await expect(camera).toHaveCount(0);
  await edit(stand, CAMERA, { name: "Чужая камера" });
  await expect(path).toContainText("Чужая камера", SOON);
});
