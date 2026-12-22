import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const FOLDER = "40000001-0000-4000-8000-000000000000";

test("папка: новая папка именем в таблице, поиск, переход", async ({ page, openApp, stand }) => {
  await openApp(`#node=${FOLDER}&tab=gen`);
  const main = page.locator(".sc");
  await main.getByRole("button", { name: "Подпапка" }).click();
  await page.getByLabel("Имя новой папки").fill("Новая проверка");
  await page.getByLabel("Имя новой папки").press("Enter");
  await expect(page.getByLabel("Имя новой папки")).toHaveCount(0);
  const { items } = (await (await fetch(`${stand.url}/units?kind=folder&limit=1000`)).json()) as {
    items: { name: string; parentId: string | null }[];
  };
  expect(items.find((u) => u.name === "Новая проверка")?.parentId).toBe(FOLDER);
  await page.getByPlaceholder("Имя, IP, модель или сервер…").fill("новая пров");
  await expect(main.locator("tbody tr")).toHaveCount(1);
  await main.locator("tbody tr").getByText("Новая проверка").click();
  await expect(page.locator(".hd")).toContainText("Новая проверка");
});

// Папку удаляют на сервере, пока открыта страница: «Контроллер охраны — вход» лежал в ней и остаётся без папки
const INNER = "40000003-0000-4000-8000-000000000000";
const DEVICE = "Контроллер охраны — вход";
const unit = async (url: string, uid: string) =>
  (await (await fetch(`${url}/units/${uid}`)).json()) as { version: string; parentId: string; domainId: string };
const remove = async (url: string, uid: string) => {
  const headers = { "If-Match": `"${(await unit(url, uid)).version}"` };
  const res = await fetch(`${url}/units/${uid}`, { method: "DELETE", headers });
  expect(res.ok, await res.text()).toBe(true);
};

test("папка: открыта страница «Без папки», папку удалил кто-то другой — её устройства есть в таблице", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=nofolder:${(await unit(stand.url, INNER)).domainId}`);
  const rows = page.locator(".sc tbody tr");
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasText: DEVICE })).toHaveCount(0);
  await remove(stand.url, INNER);
  await expect(rows.filter({ hasText: DEVICE })).toHaveCount(1);
});

test("папка: открыта страница «Без папки», камеру создал кто-то другой — она есть в таблице", async ({
  page,
  openApp,
  stand,
}) => {
  const { domainId } = await unit(stand.url, INNER);
  await openApp(`#node=nofolder:${domainId}`);
  const rows = page.locator(".sc tbody tr");
  await expect(rows.first()).toBeVisible();
  await page.getByPlaceholder("Имя, IP, модель или сервер…").fill("чужая");
  await expect(rows.filter({ hasText: "Чужая камера" })).toHaveCount(0);
  const properties = { serverId: "20000001-0000-4000-8000-000000000000", ip: "10.9.9.9", port: 80, vendor: "Axis" };
  const res = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      items: [{ kind: "camera", name: "Чужая камера", domainId, properties: { ...properties, model: "M3106" } }],
    }),
  });
  expect(((await res.json()) as { failed?: unknown[] }).failed ?? []).toEqual([]);
  await expect(rows.filter({ hasText: "Чужая камера" })).toHaveCount(1);
});

test("папка: открыты устройства из всех подпапок, подпапку удалил кто-то другой — её устройств в таблице нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${(await unit(stand.url, INNER)).parentId}&tab=gen`);
  await page.getByRole("checkbox", { name: "Устройства из всех подпапок" }).check();
  const rows = page.locator(".sc tbody tr");
  await expect(rows.filter({ hasText: DEVICE })).toHaveCount(1);
  await remove(stand.url, INNER);
  await expect(rows.filter({ hasText: DEVICE })).toHaveCount(0);
  await expect(rows.first()).toBeVisible();
});
