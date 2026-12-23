import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });

const SECRET = "Ldap-Secret-41";
interface Catalog {
  name: string;
  port: number;
  ssl: boolean;
  hasPassword: boolean;
}
const read = async (url: string, path: string) => (await fetch(url + path)).json();
const catalogs = async (url: string) => ((await read(url, "/access")) as { catalogs: Catalog[] }).catalogs;
const catalog = async (url: string, name: string) => {
  const found = (await catalogs(url)).find((c) => c.name === name);
  return found && { port: found.port, ssl: found.ssl, hasPassword: found.hasPassword };
};

const openCatalogs = async (page: Page) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: "Каталоги" }).first().click();
};
const openConnection = async (page: Page) => {
  await openCatalogs(page);
  await page.getByRole("button", { name: "corp.local" }).click();
  await page.locator("main").getByRole("tab", { name: "Подключение" }).click();
};
const plan = async (page: Page) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  return page.getByRole("dialog");
};

test("каталог: имя и пароль меняют на «Подключении»; значения пароля нет ни в плане, ни на сервере", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openConnection(page);
  const main = page.locator("main");
  const name = main.getByLabel("Название");
  const password = main.getByLabel("Пароль", { exact: true });
  await expect(main).toContainText("Пароль задан. Консоль его не показывает");
  await expect(password).toHaveValue("");

  await name.fill(" ");
  await name.press("Enter");
  await expect(name).toHaveValue("corp.local");
  await name.fill("office.local");
  await name.press("Enter");
  await expect(main.getByRole("heading", { level: 1 })).toContainText("office.local");
  await password.fill(SECRET);
  await expect(password).toHaveAttribute("type", "password");
  await expect(main).toContainText("Новый пароль в черновике");
  await password.fill("");
  await expect(main).toContainText("Пароль задан. Консоль его не показывает");
  await main.getByLabel("Учётная запись для чтения").fill("svc-new@corp.local");
  await expect(main).toContainText("Останется прежний пароль");
  await main.getByLabel("Учётная запись для чтения").fill("svc-vms@corp.local");
  await password.fill(SECRET);

  const dialog = await plan(page);
  await expect(dialog).toContainText("Каталог corp.local переименован в office.local");
  await expect(dialog).toContainText("Сменить пароль каталога office.local");
  await expect(dialog).not.toContainText("подключение изменено");
  await expect(dialog).not.toContainText(SECRET);
  await clickApply(dialog.getByRole("button", { name: "Применить", exact: true }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);

  await expect(password).toHaveValue("");
  await expect(main).toContainText("Пароль задан. Консоль его не показывает");
  expect(await catalog(stand.url, "office.local")).toEqual({ port: 636, ssl: true, hasPassword: true });
  for (const path of ["/access", "/access/history?limit=100", "/journal?limit=100"])
    expect(JSON.stringify(await read(stand.url, path)), path).not.toContain(SECRET);
});

test("каталог: смена SSL переключает обычный порт, свой порт остаётся; пустой порт — обычный", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openConnection(page);
  const main = page.locator("main");
  const port = main.getByLabel("Порт", { exact: true });
  const ssl = main.getByRole("switch", { name: "SSL" });
  await expect(port).toHaveValue("636");
  await ssl.click();
  await expect(port).toHaveValue("389");
  await expect(page.getByText("Порт изменён на 389")).toBeVisible();
  await ssl.click();
  await expect(port).toHaveValue("636");

  // Набранное не потерялось, хотя из поля сразу нажали на переключатель
  await port.fill("3269");
  await ssl.click();
  await expect(ssl).toHaveAttribute("aria-checked", "false");
  await expect(port).toHaveValue("3269");

  await port.fill("");
  await port.press("Enter");
  await expect(port).toHaveValue("389");
  // С 0.109.0 сменили порт или SSL каталога с сохранённым паролем — пароль вводят снова: иначе он ушёл бы на новый адрес
  await main.getByLabel("Пароль", { exact: true }).fill(SECRET);
  await (await plan(page)).getByRole("button", { name: "Применить", exact: true }).click();
  await expect.poll(() => catalog(stand.url, "corp.local")).toEqual({ port: 389, ssl: false, hasPassword: true });
});

test("новый каталог: порт следует за SSL, пароль уходит на сервер и не остаётся в браузере", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openCatalogs(page);
  await page.getByRole("button", { name: "Добавить каталог" }).click();
  const wizard = page.getByRole("dialog");
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Название").fill("lab.local");
  await wizard.getByLabel("Сервер").fill("dc.lab.local");
  await expect(wizard.getByLabel("Порт")).toHaveValue("636");
  await wizard.getByRole("switch", { name: "SSL" }).click();
  await expect(wizard.getByLabel("Порт")).toHaveValue("389");
  await wizard.getByLabel("Порт").fill("");
  await wizard.getByLabel("Учётная запись для чтения").fill("svc@lab.local");
  await wizard.getByLabel("Base DN").fill("DC=lab,DC=local");
  await next();
  await next();
  await expect(wizard).toContainText("dc.lab.local:389");
  await expect(wizard).toContainText("Пароль не задан");
  await wizard.getByRole("button", { name: "Назад" }).click();
  await wizard.getByRole("button", { name: "Назад" }).click();
  await wizard.getByLabel("Пароль", { exact: true }).fill(SECRET);
  const stored = () =>
    page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
  expect(await stored()).not.toContain(SECRET);
  // Свёрнутое окно пароля не хранит и говорит об этом
  await wizard.getByRole("button", { name: "Закрыть", exact: true }).click();
  expect(await stored()).not.toContain(SECRET);
  await page.getByRole("button", { name: "Добавить каталог" }).click();
  await expect(wizard).toContainText("Ввести его ещё раз");
  await next();
  await next();
  await expect(wizard).toContainText("Ввести его ещё раз");
  await wizard.getByRole("button", { name: "Назад" }).click();
  await wizard.getByRole("button", { name: "Назад" }).click();
  await wizard.getByLabel("Пароль", { exact: true }).fill(SECRET);
  await next();
  await next();
  await expect(wizard).toContainText("Пароль задан");
  await expect(wizard).not.toContainText(SECRET);
  await wizard.getByRole("button", { name: "В черновик" }).click();

  expect(await stored()).not.toContain(SECRET);
  const dialog = await plan(page);
  await expect(dialog).toContainText("Добавлен каталог lab.local (dc.lab.local:389)");
  await expect(dialog).toContainText("Задать пароль каталога lab.local");
  await expect(dialog).not.toContainText(SECRET);
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  await expect.poll(() => catalog(stand.url, "lab.local")).toEqual({ port: 389, ssl: false, hasPassword: true });
  expect(JSON.stringify(await catalogs(stand.url))).not.toContain(SECRET);
});

test("система без accessCatalogPassword: поля пароля нет, имя меняют", async ({ page, openApp, stand }) => {
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { capabilities: { features: string[] } };
    body.capabilities.features = body.capabilities.features.filter((f) => f !== "accessCatalogPassword");
    await route.fulfill({ response: res, json: body });
  });
  await openApp();
  await openConnection(page);
  const main = page.locator("main");
  await main.getByLabel("Название").fill("office.local");
  await main.getByLabel("Название").press("Enter");
  await expect(main.getByLabel("Пароль")).toHaveCount(0);
  await (await plan(page)).getByRole("button", { name: "Применить", exact: true }).click();
  await expect.poll(() => catalog(stand.url, "office.local")).toBeTruthy();

  await openCatalogs(page);
  await page.getByRole("button", { name: "Добавить каталог" }).click();
  const wizard = page.getByRole("dialog");
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Название").fill("lab.local");
  await wizard.getByLabel("Сервер").fill("dc.lab.local");
  await expect(wizard.getByLabel("Пароль")).toHaveCount(0);
  await wizard.getByLabel("Учётная запись для чтения").fill("svc@lab.local");
  await wizard.getByLabel("Base DN").fill("DC=lab");
  await next();
  await next();
  await expect(wizard).not.toContainText("Пароль");
  await wizard.getByRole("button", { name: "В черновик" }).click();
  const sent = page.waitForRequest((r) => r.url().endsWith("/access/apply"));
  await (await plan(page)).getByRole("button", { name: "Применить", exact: true }).click();
  expect((await sent).postData()).not.toContain('"password"');
});

/** Роль «Охрана» получает функции — их раздел виден и не администратору. */
async function giveGuard(url: string, feat: readonly string[], ur = "NO") {
  const { version, roles } = (await (await fetch(`${url}/access`)).json()) as {
    version: string;
    roles: { id: string; name: string; global: { feat: string[] }; spread?: unknown }[];
  };
  const row = roles.find((r) => r.name === "Охрана");
  if (!row) throw new Error("нет роли «Охрана»");
  const value = { ...row, global: { ...row.global, ur, feat: [...row.global.feat, ...feat] } };
  delete value.spread;
  const res = await fetch(`${url}/access/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version,
      changes: [{ kind: "role", id: row.id, op: "set", value }],
      history: [],
      cellHistory: [],
    }),
  });
  if (!res.ok) throw new Error(`права роли: ${res.status} ${await res.text()}`);
}

test("не администратор: поле пароля закрыто, консоль говорит, кто его задаёт", async ({ page, openApp, stand }) => {
  await openApp();
  await giveGuard(stand.url, ["USERS_RIGHTS_SETUP"], "ALL");
  const res = await fetch(`${stand.url}/test/act-as`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "olga" }),
  });
  expect(res.ok).toBe(true);
  await page.reload();
  await openConnection(page);
  const note = "Пароль каталога задаёт только администратор";
  const main = page.locator("main");
  await expect(main.getByLabel("Пароль", { exact: true })).toBeDisabled();
  await expect(main).toContainText(note);

  await openCatalogs(page);
  // Пакет, где изменились только каталоги, сервер примет лишь от администратора
  await expect(page.getByRole("button", { name: "Добавить каталог" })).toBeDisabled();
});
