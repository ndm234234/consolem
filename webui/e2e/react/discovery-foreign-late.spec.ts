import { expect, test } from "../stand.ts";

// Сам подхват чужого поиска — e2e/app/discovery-foreign.spec.ts
test.use({ ui: "new" });
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const OFFICE = "20000001-0000-4000-8000-000000000000";
const serversOf = (url: URL) =>
  url.pathname.endsWith("/units") &&
  url.searchParams.get("implements") === "vms.server/1" &&
  url.searchParams.get("domainId") === DOMAIN;
const poster =
  (url: string) =>
  (path: string, body: object = {}) =>
    fetch(`${url}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

test("чужой поиск подхватили раньше, чем прочитаны серверы: окно показывает его сервер, когда они пришли", async ({
  page,
  stand,
}) => {
  const post = poster(stand.url);
  // Часы стоят: чужой поиск не кончится сам
  await post("/test/reset", { fixture: "demo", freezeClock: true });
  expect((await post(`/units/${DOMAIN}/discovery`, { serverId: OFFICE })).status).toBe(202);
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(serversOf, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  await expect(page.getByText("Другой поиск в сети домена уже идёт.")).toBeVisible();
  release();
  await expect(page.getByRole("combobox", { name: "Сервер", exact: true })).toHaveValue(OFFICE);
});

test("чужой поиск шёл на сервере, которого нет в списке: «Обновить» ищет во всём домене, как сказано в поле", async ({
  page,
  stand,
}) => {
  const post = poster(stand.url);
  await post("/test/reset", { fixture: "demo", freezeClock: true });
  expect((await post(`/units/${DOMAIN}/discovery`, { serverId: OFFICE })).status).toBe(202);
  // Вошедший этого сервера не видит
  await page.route(serversOf, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: { uid: string }[] };
    await route.fulfill({ response, json: { ...body, items: body.items.filter((s) => s.uid !== OFFICE) } });
  });
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  await expect(page.getByText("Другой поиск в сети домена уже идёт.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Сервер", exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Остановить", exact: true }).click();
  const started = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/units/${DOMAIN}/discovery`));
  await page.getByRole("button", { name: "Обновить", exact: true }).click();
  expect((await started).postDataJSON()).not.toHaveProperty("serverId");
});
