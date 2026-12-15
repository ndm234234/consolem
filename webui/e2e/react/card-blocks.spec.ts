import { expect, test } from "../stand.ts";
test.use({ ui: "new" });
const CAMERA = "30000121-0000-4000-8000-000000000000";

// Строка плана «к/с, битрейт» — одна; крестик убирает обе правки
test("крестик сводной строки потока убирает все её правки", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await page.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Включить" }).click();
  const sub = page.getByRole("region", { name: "Параметры потоков" }).getByRole("group", { name: "Второй" });
  await sub.getByLabel("Кадров в секунду").fill("10");
  await sub.getByRole("spinbutton", { name: /^Наибольший битрейт/ }).fill("600");
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  const rows = plan.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await plan.getByRole("button", { name: /Убрать из плана: .*битрейт/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(plan).not.toContainText("битрейт");
});

// Фигуру тянут, пока фокус в поле другого блока, — правка у своего блока
test("маску тянут с фокусом в другом блоке: «Отменить» у маски, не у потоков", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const mask = page.getByRole("region", { name: "Маска приватности" });
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  const text = page.getByRole("region", { name: "Наложение текста" });
  await mask.getByRole("button", { name: "Прямоугольник" }).click();
  const frame = mask.getByRole("application");
  for (const at of [80, 200]) await frame.click({ position: { x: at, y: at } });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(mask.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
  await streams.getByLabel("Имя потока").first().focus();
  // Блок маски после «Применить» рисуется заново
  await expect(() => frame.scrollIntoViewIfNeeded({ timeout: 1000 })).toPass();
  const box = await frame.boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + 140, box.y + 140);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 160, { steps: 5 });
  await page.mouse.up();
  await expect(mask.getByRole("button", { name: "Отменить", exact: true })).toBeVisible();
  await expect(streams.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
  await expect(text.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
});

// Пока план применяют, человек печатает в другом блоке
test("«Применить» не перерисовывает блок, в котором печатают", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("region", { name: "Подключение" }).getByLabel("IP-адрес", { exact: true }).fill("192.168.2.99");
  let free = () => {};
  const wait = new Promise<void>((go) => (free = go));
  await page.route("**/operations/*", async (route) => {
    await wait;
    await route.continue();
  });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.locator(".modal")).toHaveCount(0);
  const field = page.getByRole("region", { name: "Идентификация объекта" }).getByRole("textbox").first();
  await field.focus();
  const node = await field.elementHandle();
  free();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  // Поле то же самое, а не нарисованное заново
  expect(await node.isVisible()).toBe(true);
  await expect(field).toBeFocused();
});

// Набранное с ошибкой в план не идёт, но его можно отменить
test("регистратор: негодный адрес — у блока «Отменить», плана нет", async ({ page, openApp }) => {
  await openApp("#node=30000046-0000-4000-8000-000000000000&tab=gen");
  const conn = page.getByRole("region", { name: "Подключение" });
  const address = conn.getByLabel("IP-адрес");
  const was = await address.inputValue();
  await address.fill("0.0.0.0");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  await conn.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(address).toHaveValue(was);
  await expect(conn.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
});
