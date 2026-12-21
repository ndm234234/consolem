import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Расхождения со старой консолью, которые нашёл обходчик двух консолей
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const CAMERA = id(30000013);
const openRule = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("treeitem", { name }).click();
};

test("камера: в папку — только папки своего домена; убрали из папки — путь через другую", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const list = page.locator("main select.lst-add").first();
  await expect(list.locator("option", { hasText: "Периметр — все площадки" })).toHaveCount(1);
  // Камера в этих папках уже лежит
  await expect(list.locator("option", { hasText: /Входные группы|Ночной обход/ })).toHaveCount(0);
  await expect(list.locator("option", { hasText: "Резервный узел" })).toHaveCount(0);
  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await expect(path).toContainText("Входные группы");
  await page.getByRole("button", { name: "Убрать", exact: true }).first().click();
  await expect(path).toContainText("Ночной обход");
  await expect(path).not.toContainText("Входные группы");
  await expect(list.locator("option", { hasText: "Входные группы" })).toHaveCount(1);
});

test("камера, «Видео»: живое просит отмеченный поток и сеть", async ({ page, openApp, stand }) => {
  const live = page.waitForRequest((r) => r.method() === "POST" && r.url() === `${stand.url}/units/${CAMERA}/live`);
  await openApp(`#node=${CAMERA}&tab=vid`);
  expect((await live).postDataJSON()).toMatchObject({ network: "local", streamId: "main" });
});

test("«Добавить устройства»: поиск IP-устройств без category, с сервером камеры", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const start = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/discovery"));
  await page.getByRole("button", { name: "Добавить устройства" }).first().click();
  const body = (await start).postDataJSON() as Record<string, unknown>;
  expect(body).toEqual({ serverId: id(20000001) });
  expect(stand.url).toBeTruthy();
});

test("правило: пустой импульс — замечание, а не «включить»; кто на событии — с новым названием", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRule(page, "Охрана входа ночью");
  await page.getByLabel("Название").fill("Охрана входа");
  await expect(page.getByRole("group", { name: "Порядок выполнения" })).toContainText("Охрана входа · это правило");
  const pulse = page.getByLabel(/^Импульс, мс, от 1 до 60000/);
  await pulse.fill("");
  await expect(pulse).toBeVisible();
  await expect(page.getByText("«Управлять реле»: не заполнено поле «Импульс, мс»").first()).toBeVisible();
});

test("правило: сдвиг шага объявляет место, смена условия оставляет подходящее устройство", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRule(page, "Охрана входа ночью");
  await page.getByRole("button", { name: "Ниже пункт 1" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Пункт перемещён на позицию 2" })).toHaveCount(1);
  await page.getByLabel("Вид условия 1").selectOption({ label: "Устройство на связи" });
  await expect(page.getByText("не выбрано устройство")).toHaveCount(0);
});

test("режимы: builtin в теле записи не уходит", async ({ page, openApp, stand }) => {
  await openApp();
  await openRule(page, "Охрана входа ночью");
  const put = page.waitForRequest((r) => r.method() === "PUT" && r.url() === `${stand.url}/modes`);
  await page.getByRole("checkbox", { name: /Ночь/ }).first().click();
  const { items } = (await put).postDataJSON() as { items: Record<string, unknown>[] };
  expect(items.some((m) => "builtin" in m)).toBe(false);
});

test("камера: пустое имя идёт в черновик, как в старой; отказ сервера — «Укажите имя» у поля", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const ident = page.getByRole("region", { name: "Идентификация объекта" });
  const name = ident.getByRole("textbox", { name: "Имя", exact: true });
  await name.fill("");
  await expect(ident.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/Не применено: 1 изменение — Имя/)).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("alert")
    .getByRole("button", { name: /Укажите имя/ })
    .click();
  await expect(ident.getByRole("textbox", { name: /^Имя(изменено)?$/ })).toBeFocused();
  await expect(ident.getByRole("alert")).toContainText("Укажите имя");
});

test("домен: пустое имя — в черновике, «Указать имя домена» у поля, план закрыт", async ({ page, openApp }) => {
  await openApp(`#node=${id(10000001)}&tab=gen`);
  await page.getByRole("main").getByRole("textbox", { name: "Имя", exact: true }).fill("");
  await expect(page.getByRole("main").getByRole("alert").filter({ hasText: "Указать имя домена" })).toBeVisible();
  await expect(page.getByText(/Не применено: 1 изменение — Имя/)).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.locator(".toast-i").filter({ hasText: "Указать имя домена" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
