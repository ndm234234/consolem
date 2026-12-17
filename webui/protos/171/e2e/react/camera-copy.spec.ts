import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
// «Главный вход»: надписи на кадре, детекторы, модель DS-2CD2143G2
const CAMERA = "30000013-0000-4000-8000-000000000000";

test("камера: «Применить к другим…» — выбор, план, применение", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Далее" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /Надписи на кадре/ }).check();
  await dialog.getByRole("checkbox", { name: /^Видео/ }).check();

  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog.getByRole("button", { name: "Показать план (0)" })).toBeDisabled();

  // Другая модель видео не получит
  await dialog.getByPlaceholder("Имя, IP, модель, сервер…").fill("Ворота №1");
  await expect(dialog.getByText("Ничего не найдено")).toBeVisible();
  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  await expect(dialog.getByText("не получит: видео")).toBeVisible();
  await dialog.getByRole("checkbox", { name: /Ворота №1/ }).check();

  await dialog.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(dialog.getByRole("row", { name: /^1 Надписи на кадре: 1 1 / })).toBeVisible();
  await expect(dialog.getByText("План пропустит 1 объект: видео (Ворота №1)")).toBeVisible();
  await dialog.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .* · 1/)).toBeVisible();
  const read = async () =>
    (
      (await (await fetch(`${stand.url}/units/30000121-0000-4000-8000-000000000000`)).json()) as {
        properties: Record<string, unknown>;
      }
    ).properties["overlayTexts"];
  expect(await read()).toMatchObject([{ text: "Главный вход" }]);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(read).toBeUndefined();
});

test("камера: «Применить к другим…» — детекторы, строки подряд с Shift", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Детектор 10/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  const rows = dialog.locator(".cp-row").getByRole("checkbox");
  await expect(rows.nth(1)).toBeVisible();
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ["Shift"] });
  await dialog.getByRole("button", { name: "Показать план (2)" }).click();
  await expect(dialog.getByText(/^Детектор «/).first()).toBeVisible();
  await dialog.getByRole("button", { name: /Применить/ }).click();
  await expect(page.getByText(/^Применено: .* · 2/)).toBeVisible();
});

test("оповещатель: «Применить к другим…» — таким же объектам", async ({ page, openApp }) => {
  await openApp("#node=30000002-0000-4000-8000-000000000000");
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^SMTP/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("checkbox", { name: /Email — дежурная смена/ }).check();
  await dialog.getByRole("button", { name: "Показать план (1)" }).click();
  await dialog.getByRole("button", { name: "Применить (4)" }).click();
  await expect(page.getByText(/^Применено: .* · 4/)).toBeVisible();
});

test("камера: «Применить к другим…» — отбор по серверу и папке", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Надписи на кадре/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  // Сразу — камеры той же модели
  await expect(
    dialog.getByText(/^Показаны камеры той же модели \(Hikvision DS-2CD2143G2\): \d+ из \d+$/),
  ).toBeVisible();
  await dialog.getByRole("button", { name: /^Фильтр списка/ }).click();
  await expect(dialog.getByRole("button", { name: /^Hikvision DS-2CD2143G2/ })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: /^все/ }).click();
  const all = await dialog.locator(".cp-row").count();
  await dialog.locator(".bk-facet", { hasText: "папки" }).locator(".bk-chip").first().click();
  await expect(dialog.getByText(/^Показано/)).toBeVisible();
  expect(await dialog.locator(".cp-row").count()).toBeLessThan(all);
});

test("«Применить к другим…» по шагам: выбор и поиск на месте, Esc не закрывает окно", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  const step = (name: RegExp) => dialog.getByRole("button", { name });
  await expect(step(/Кому$/)).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /^Надписи на кадре/ }).check();
  await step(/Кому$/).click();
  await expect(dialog.getByText("Копируем: Надписи на кадре")).toBeVisible();
  await expect(dialog.getByText("Отметить, кому копировать")).toBeVisible();
  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  const search = dialog.getByPlaceholder("Имя, IP, модель, сервер…");
  await search.fill("Ворота №1");
  await dialog.getByRole("checkbox", { name: /Ворота №1/ }).check();

  // План — шаг того же окна; с него возвращаются к любому шагу
  await step(/План$/).click();
  await expect(dialog.getByRole("button", { name: "Применить (1)" })).toBeVisible();
  await dialog.getByRole("button", { name: "Назад" }).click();
  await expect(search).toHaveValue("Ворота №1");
  await expect(dialog.getByRole("checkbox", { name: /Ворота №1/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Изменить" }).click();
  await expect(dialog.getByRole("checkbox", { name: /^Надписи на кадре/ })).toBeChecked();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  // Копировать нечего — дальше нельзя
  await dialog.getByRole("checkbox", { name: /^Надписи на кадре/ }).uncheck();
  await expect(step(/Кому$/)).toBeDisabled();
  await expect(step(/План$/)).toBeDisabled();
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
});

test("«Применить к другим…»: фильтр по модели не включается, когда он никого не скрывает", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  // Видео получит только та же модель: в списке и так только она
  await dialog.getByRole("checkbox", { name: /^Видео/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog.locator(".cp-row").first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Фильтр списка", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Сбросить фильтр" })).toHaveCount(0);
});

test("«Периферия»: поиск ничего не нашёл — таблица говорит об этом", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=io`);
  const main = page.getByRole("main");
  await main.getByPlaceholder("Найти объект").fill("нет такого");
  await expect(main.getByText("Ничего не найдено")).toBeVisible();
});
