import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const SERVER = "20000001-0000-4000-8000-000000000000";
const NVR = "30000046-0000-4000-8000-000000000000";

test("устройства сервера: сортировка, группировка, ширина, отбор, отметки", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=gen`);
  await page.locator(".tab", { hasText: "Устройства" }).click();
  const table = page.locator("main table");
  const first = table.locator("tbody tr").first();
  await expect(first).toContainText("Главный вход");
  await table.getByRole("button", { name: "Камера", exact: true }).click();
  await expect(table.getByRole("columnheader", { name: /^Камера/ })).toHaveAttribute("aria-sort", "ascending");
  await page.getByLabel("Группировать").selectOption({ label: "Производитель" });
  await expect(table.locator("tr.lan-grp").first()).toContainText("Axis");
  await page.getByRole("separator", { name: "Ширина столбца «Камера»" }).press("ArrowRight");
  await page.getByRole("button", { name: "Сбросить ширину" }).click();
  await page.getByPlaceholder("Имя, IP, MAC, производитель, модель…").fill("192.168.1.22");
  await expect(table.locator("tr.lan-r")).toHaveCount(1);
  await page.getByPlaceholder("Имя, IP, MAC, производитель, модель…").fill("");

  // Отметки не уводят из таблицы: к выборке — из панели под деревом
  await table.getByRole("checkbox").nth(1).check();
  await table.getByRole("checkbox").nth(2).check();
  await expect(table).toBeVisible();
  await page.getByRole("button", { name: "К выборке (2) →" }).click();
  await expect(page.getByRole("heading", { name: "2 камеры" })).toBeVisible();
});

test("срез «Детекторы»: таблица, отбор, поддетекторы", async ({ page, openApp }) => {
  await openApp("");
  await page
    .locator("#aside")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await expect(page.getByRole("heading", { name: "Детекторы" })).toBeVisible();
  const rows = page.locator("tr.dl-r:not(.dl-sr)");
  // Фильтр свёрнут: под полем — что он оставил, и ссылка, которая его сбрасывает
  await expect(page.getByRole("button", { name: /^Нет линии/ })).toHaveCount(0);
  const funnel = page.locator("main").getByRole("button", { name: /^Фильтр списка/ });
  await funnel.click();
  await page.getByRole("button", { name: /^Нет линии/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.locator(".dl-warn")).toBeVisible();
  await funnel.click();
  await expect(page.getByRole("button", { name: /^Нет линии/ })).toHaveCount(0);
  await expect(funnel).toHaveAccessibleName("Фильтр списка применён");
  await expect(page.getByText(/^Показано 1 из \d+: Нет линии$/)).toBeVisible();
  await page.getByRole("button", { name: "Сбросить фильтр" }).click();
  await expect(funnel).toHaveAccessibleName("Фильтр списка");
  await page.getByPlaceholder("Имя, вид, камера или модель…").fill("Детектор движения");
  await page.getByRole("button", { name: "Показать поддетекторы" }).click();
  await expect(page.locator("tr.dl-sr").first()).toBeVisible();
  await rows.first().getByRole("button", { name: "Детектор движения" }).click();
  await expect(page.locator(".cr-cur")).toHaveText("Детектор движения");
});

test("регистратор: «Настроить отмеченные»", async ({ page, openApp }) => {
  await openApp(`#node=${NVR}&tab=chan`);
  const table = page.locator("table.ips-ch");
  await table.getByRole("checkbox").nth(1).check();
  await table.getByRole("checkbox").nth(2).check();
  await page.getByRole("button", { name: "Настроить отмеченные →" }).click();
  await expect(page.getByRole("heading", { name: "2 камеры" })).toBeVisible();
});

test("ширина столбцов папки: скрытые столбцы не теряют ширину", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("treeitem", { name: "Инвентаризация" }).first().locator(".nm").click();
  await page.setViewportSize({ width: 1440, height: 700 });
  const table = page.locator("main table").first();
  const first = table.locator("th", { has: page.getByRole("separator") }).first();
  const width = async () => (await first.boundingBox())?.width ?? 0;
  const edge = table.getByRole("separator").first();
  // Первое нажатие ещё и закрепляет ширину всех столбцов: сравниваем со вторым
  await edge.press("ArrowRight");
  const before = await width();
  await edge.press("Shift+ArrowRight");
  await expect.poll(width).toBeGreaterThan(before + 1);
  await page.setViewportSize({ width: 1900, height: 700 });
  const widths = await page.evaluate<number[]>(
    "[...document.querySelectorAll('main table thead th')].map((th) => th.offsetWidth)",
  );
  expect(widths.filter((w) => w === 0)).toEqual([]);
});

test("папка: «также в: …» называет другие папки, «Изменить параметры…» — для двух и больше", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await page.getByRole("treeitem", { name: "Входные группы" }).first().locator(".nm").click();
  const main = page.getByRole("main");
  const row = (name: string) => main.getByRole("row").filter({ has: page.getByRole("button", { name, exact: true }) });
  const unit = (await (await fetch(`${stand.url}/units/30000041-0000-4000-8000-000000000000`)).json()) as {
    name: string;
    folders: string[];
  };
  const names = await Promise.all(
    unit.folders.map(async (id) => ((await (await fetch(`${stand.url}/units/${id}`)).json()) as { name: string }).name),
  );
  const also = row(unit.name).getByText(/^также в: /);
  await expect(also).toBeVisible();
  for (const name of names.filter((n) => n !== "Входные группы")) await expect(also).toContainText(name);
  await expect(also).not.toContainText("Входные группы");

  const edit = main.getByRole("button", { name: "Изменить параметры…" });
  await main.getByRole("checkbox", { name: "Отметить Запасной вход" }).check();
  await expect(edit).toHaveCount(0);
  await main.getByRole("checkbox", { name: "Отметить Главный вход" }).check();
  await edit.click();
  await expect(page.getByRole("heading", { name: "2 камеры" })).toBeVisible();
});
