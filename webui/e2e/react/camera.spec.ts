import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const CAMERA = "30000121-0000-4000-8000-000000000000";

test("камера, «Подключение»: изменить, отменить, добавить в план, применить", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const conn = page.getByRole("region", { name: "Подключение" });
  await expect(conn.getByLabel("IP-адрес", { exact: true })).toHaveValue("192.168.2.21");
  await conn.getByLabel("IP-адрес", { exact: true }).fill("192.168.2.99");
  await conn.getByRole("button", { name: "Отменить" }).click();
  await expect(conn.getByLabel("IP-адрес", { exact: true })).toHaveValue("192.168.2.21");
  await expect(page.getByText("Не применено")).toHaveCount(0);
  await conn.getByLabel("IP-адрес", { exact: true }).fill("192.168.2.99");
  await expect(conn.getByText("В плане", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  const unit = (await (await fetch(`${stand.url}/units/${CAMERA}`)).json()) as { properties: Record<string, unknown> };
  expect(unit.properties["ip"]).toBe("192.168.2.99");
});

test("камера: папку убрать — через план; раздел свернуть", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const folders = page.getByRole("region", { name: "Расположение" });
  await expect(folders.getByRole("button", { name: "Убрать" })).toHaveCount(2);
  await folders.getByRole("link", { name: "Входные группы" }).getByRole("button", { name: "Убрать" }).click();
  await expect(folders.getByRole("button", { name: "Убрать" })).toHaveCount(1);
  const saved = async () => {
    const unit = (await (await fetch(`${stand.url}/units/${CAMERA}`)).json()) as { folders: string[] };
    return unit.folders.length;
  };
  expect(await saved()).toBe(2);
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("cell", { name: "Папки", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Применить (1)" }).click();
  await expect.poll(saved).toBe(1);
  const toggle = page.getByRole("button", { name: "Свернуть или развернуть «Расположение»" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("камера: производитель RTSP — вместо IP адрес потока", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const conn = page.getByRole("region", { name: "Подключение" });
  await conn.getByLabel("Производитель").fill("RTSP");
  await expect(conn.getByLabel("RTSP", { exact: true })).toBeVisible();
  await expect(conn.getByLabel("IP-адрес", { exact: true })).toHaveCount(0);
});

test("камера, «Отправлять настройки устройству»: вопрос, Enter — да", async ({ page, openApp }) => {
  await openApp("#node=30000013-0000-4000-8000-000000000000&tab=gen");
  await page.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Включить" })).toBeFocused();
  await expect(page.getByText(/^Не применено/)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
});
