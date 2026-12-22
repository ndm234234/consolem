import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Тупики поддетекторов (старая консоль fdafde02, прототип 155): поиск вида поддетектора в списке детекторов камеры
// говорит, где его создают; мастер «Добавить детекторы» — заметка о поддетекторе; план нового поддетектора называет вид
// и значения не по умолчанию
const POSE = "30000013-0080-4000-8000-000000000002";
const SEARCH = "Имя или тип детектора…";

const panel = (page: Page) => page.locator("#dwRight");
const plan = async (page: Page) => {
  await page.getByRole("button", { name: /^Показать план/ }).click();
};

test("список детекторов камеры: поиск по виду поддетектора и подсказка", async ({ page, openApp }) => {
  await openApp(`#node=${POSE}`);
  await page.getByText("Детекторы камеры «Главный вход»").click();
  await page.getByPlaceholder(SEARCH).fill("перех");
  await expect(
    page
      .getByText("Поддетектор «Переход из области в область» создают в этом детекторе: вкладка «Поддетекторы».")
      .first(),
  ).toBeVisible();
  await page.getByPlaceholder(SEARCH).fill("Детектор поз");
  await expect(page.getByText("Детектор поз · серверный", { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/создают в этом детекторе/)).toHaveCount(0);
});

test("мастер «Добавить детекторы»: заметка о поддетекторе", async ({ page, openApp }) => {
  await openApp(`#node=${POSE}`);
  await page.getByText("Детекторы камеры «Главный вход»").click();
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  const find = page.getByPlaceholder("Найти вид детектора…");
  await find.fill("переход между");
  await expect(
    page.getByText(
      "«Переход из области в область» — поддетектор. Его создают в детекторе, который следит за объектами: открыть детектор камеры, вкладка «Поддетекторы», кнопка «Создать поддетектор».",
    ),
  ).toBeVisible();
  // Вид с одноимённым детектором в списке заметка не называет: его создают здесь же
  await find.fill("оставлен");
  await expect(page.getByText(/«Оставленный предмет» — поддетектор/)).toHaveCount(0);
  await find.fill("");
  await expect(page.getByText(/— поддетектор\. Его создают/)).toHaveCount(0);
});

test("план нового поддетектора: вид и значения не по умолчанию", async ({ page, openApp }) => {
  await openApp(`#node=${POSE}`);
  await page.getByRole("tab", { name: /Поддетекторы/ }).click();
  const p = panel(page);
  await p.getByRole("button", { name: "Создать поддетектор" }).click();
  await p.getByText("Пересечение линии", { exact: true }).click();
  await plan(page);
  await expect(page.getByText("консоль добавит: Пересечение линии", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await p.getByRole("button", { name: /^(Справа налево|Слева направо|Сверху вниз|Снизу вверх) \(B → A\)$/ }).click();
  await plan(page);
  await expect(
    page.getByText(
      /^консоль добавит: Пересечение линии, направление: (справа налево|слева направо|сверху вниз|снизу вверх) \(B → A\)$/,
    ),
  ).toBeVisible();
});

test("после мастера поиск в списке детекторов камеры сброшен, новый детектор виден", async ({ page, openApp }) => {
  const CAMERA = "30000041-0000-4000-8000-000000000000";
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByPlaceholder(SEARCH).fill("zzzzqq");
  await expect(page.getByText("Ничего не найдено").first()).toBeVisible();
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await page.getByRole("radio", { name: /^Движение в запрещённом направлении VI/ }).check();
  await page.getByRole("button", { name: "Далее" }).click();
  const box = await page.locator(".dw-stage, .lf-wrap").first().boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + 0.3 * box.width, box.y + 0.5 * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.7 * box.width, box.y + 0.5 * box.height, { steps: 5 });
  await page.mouse.up();
  const create = page.getByRole("button", { name: "Создать 1 детектор" });
  for (let i = 0; i < 3 && !(await create.isVisible()); i++) await page.getByRole("button", { name: "Далее" }).click();
  // Правило мастер создаёт после детектора: журнал записей ждёт и его
  const rule = page.waitForResponse((r) => r.request().method() === "POST" && /\/rules$/.test(r.url()));
  await create.click();
  await expect(page.getByPlaceholder(SEARCH)).toHaveValue("");
  await expect(page.getByText(/^Движение в запрещённом направлении VI/).first()).toBeVisible();
  await rule;
});
