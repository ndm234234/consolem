import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
// «Главный вход»: локальное хранилище, карта памяти, правила записи
const CAMERA = "30000013-0000-4000-8000-000000000000";
// «Ворота №1»: ни детекторов, ни карты памяти
const PLAIN = "30000121-0000-4000-8000-000000000000";

const read = async (url: string) =>
  (await (await fetch(`${url}/units/${CAMERA}`)).json()) as { properties: Record<string, unknown> };

test("камера, «Архив»: второе хранилище, срок и поток — в план и на сервер", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await expect(storages.getByText("запись: ждёт · На сервере нет места")).toBeVisible();
  const add = storages.getByLabel("Привязать к хранилищу");
  await add.selectOption({ index: 1 });
  await expect(storages.getByLabel("Режим записи")).toHaveCount(2);
  await storages.getByLabel("Срок, дней").nth(1).fill("7");
  await page.getByRole("button", { name: /Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByText("срок 7 дн.")).toBeVisible();
  await plan.getByRole("button", { name: /Применить/ }).click();
  await expect
    .poll(async () => {
      const { properties } = await read(stand.url);
      return properties["extraArchives"];
    })
    .toMatchObject([{ retentionDays: 7 }]);
});

test("камера, «Архив»: отвязать от хранилища", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages.getByRole("button", { name: /^Ещё · / }).click();
  await page.getByRole("menuitem", { name: "Отвязать от хранилища…" }).click();
  const question = page.getByRole("dialog");
  await expect(question.getByText("запись остановится")).toBeVisible();
  await question.getByRole("button", { name: "Отвязать" }).click();
  await expect(storages.getByText("Камера не привязана к хранилищу")).toBeVisible();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect.poll(async () => (await read(stand.url)).properties).not.toHaveProperty("archiveId", expect.any(String));
});

test("камера, «Архив»: по движению — детектор и правило создаются отсюда", async ({ page, openApp }) => {
  await openApp(`#node=${PLAIN}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages.getByLabel("Режим записи").selectOption({ label: "По движению" });
  await expect(storages.getByText("Сервер создаст правило записи")).toBeVisible();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect(storages.getByText("запускает запись, пока детектор видит движение")).toBeVisible();
  await expect(page.getByRole("region", { name: "Запись по правилам" })).toBeVisible();
});

test("камера, «Архив»: обход и скан", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const watches = page.getByRole("region", { name: "Обход архива устройства" });
  await watches.getByRole("button", { name: "Обход", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Сохранять").selectOption({ label: "Минуты вокруг находок" });
  await dialog.getByRole("button", { name: "Завести" }).click();
  await expect(watches.getByRole("cell", { name: /Минуты вокруг находок/ })).toBeVisible();
  await watches.getByRole("button", { name: "Снять" }).click();
  await dialog.getByRole("button", { name: "Снять" }).click();
  await expect(watches.getByRole("table")).toHaveCount(0);

  const scans = page.getByRole("region", { name: "Скан архива" });
  await scans.getByRole("button", { name: "Скан", exact: true }).click();
  await dialog.getByRole("button", { name: "Запустить" }).click();
  await expect(scans.getByRole("row", { name: "Движение" })).toBeVisible();
});
