import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Замечания ngp при переходе на консоль на React (ответ на запрос 080151Z, пп. 2.2–2.4)
test.use({ ui: "new" });
const CAMERA = "30000013-0000-4000-8000-000000000000";

interface Kind {
  kind: string;
  schema: { properties?: Record<string, { readOnly?: boolean }> };
}
/** Виды, как у системы, где кодек потока только для чтения, а битрейта, качества и опорного кадра нет. */
const GONE = ["codecProfile", "bitrateMode", "bitrateKbps", "quality", "gopFrames", "smartCodec"];
const fewStreamFields = async (page: Page) =>
  page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Kind[] };
    for (const { kind, schema } of body.items) {
      delete schema.properties?.["streamsMode"];
      if (kind !== "stream" || !schema.properties) continue;
      const kept = Object.entries(schema.properties).filter(([name]) => !GONE.includes(name));
      schema.properties = { ...Object.fromEntries(kept), codec: { ...schema.properties["codec"], readOnly: true } };
    }
    await route.fulfill({ response, json: body });
  });

test("поток: поле только для чтения — текстом, необъявленных параметров нет", async ({ page, openApp }) => {
  await fewStreamFields(page);
  await openApp(`#node=${CAMERA}&tab=vid`);
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  const main = streams.getByRole("group", { name: "Основной" });
  for (const name of ["Режим битрейта", "Опорный кадр"]) await expect(main.getByText(name)).toHaveCount(0);
  await streams.getByRole("button", { name: "Изменить" }).click();
  await expect(main.getByRole("spinbutton", { name: "Кадров в секунду" })).toBeVisible();
  await expect(main.getByRole("combobox", { name: "Кодек", exact: true })).toHaveCount(0);
  await expect(main.getByText("Кодек", { exact: true })).toBeVisible();
  for (const name of ["Профиль кодека", "Режим битрейта", "Качество", "Опорный кадр каждые"])
    await expect(main.getByText(name, { exact: true })).toHaveCount(0);
});

test("правило: смена «Сколько» убирает скрытые поля из черновика", async ({ page, openApp, stand }) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await expect(page.getByText(/сразу начнёт работать/)).toBeVisible();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  await page.getByLabel("Сколько").selectOption({ label: "на заданное число минут" });
  await page.getByRole("radio", { name: "Выключено" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const { items } = (await (await fetch(`${stand.url}/rules`)).json()) as {
    items: { name: string; steps: { params?: Record<string, unknown> }[] }[];
  };
  const params = items.find((r) => r.name === "Новое правило")?.steps[0]?.params;
  expect(params).toMatchObject({ duration: "min" });
  expect(params).not.toHaveProperty("afterSec");
});
