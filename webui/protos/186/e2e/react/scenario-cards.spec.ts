import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Карточки «Сценарий» и «Задание» в «Автоматизации» (из прототипа 159). В старой консоли их нет
test.use({ ui: "new" });
const RULE = "70000002-0000-4000-8000-000000000000";

const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem", { name });
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
// Параметры запуска — закладки: название — в открытой закладке, тип и значения — в панели под ней
const params = (page: Page) => page.locator(".agt-ptabs");
const openParam = (page: Page, n: number) =>
  params(page)
    .getByRole("tab")
    .nth(n - 1)
    .click();
const paramTitle = (page: Page) => params(page).getByLabel("Название");
const panel = (page: Page) => params(page).getByRole("tabpanel");
const addParam = (page: Page) => page.getByRole("button", { name: "Поле", exact: true }).click();
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
async function apply(page: Page) {
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(dialog).toHaveCount(0);
}
async function read<T>(url: string): Promise<T> {
  return (await (await fetch(url)).json()) as T;
}
interface Saved {
  name: string;
  properties: Record<string, unknown>;
}

test("слева — группы: сворачиваются, после перезагрузки остаются свёрнутыми", async ({ page, openApp }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  const group = row(page, /^Сценарии/);
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, /^Задания/)).toContainText("3");
  await expect(row(page, /^Исследование/)).toContainText("нет хода");
  await group.click();
  await expect(row(page, /Код по спецификации/)).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await page.getByPlaceholder(/^Имя, IP/).fill("спецификации");
  await expect(row(page, /Код по спецификации/)).toBeVisible();
});

test("сценарий: поля объекта и ход сохраняет один план", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  const main = section(page, "Сценарий");
  await main.getByLabel("Имя", { exact: true }).fill("Код по заданию");
  await main.getByLabel("Описание").fill("Новое описание");
  await main.getByRole("switch", { name: "Включён" }).click();
  await addParam(page);
  await paramTitle(page).fill("Размер");
  await panel(page).getByLabel("Тип").selectOption({ label: "список" });

  // Список без значений применить нельзя
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Поле запуска «Размер»: добавить значения списка");
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  await panel(page).getByLabel("Значения списка").fill("малый\nбольшой");
  await openParam(page, 2);
  await panel(page)
    .getByRole("button", { name: /Убрать поле/ })
    .click();
  await apply(page);

  const unit = await read<Saved>(`${stand.url}/units/work-task-codegen`);
  expect(unit.name).toBe("Код по заданию");
  expect(unit.properties["description"]).toBe("Новое описание");
  const { properties } = unit.properties["paramsSchema"] as { properties: object };
  // Код нового параметра консоль составляет из названия
  expect(Object.keys(properties)).toEqual(["subject", "razmer"]);
  expect(properties).toHaveProperty("razmer", { type: "string", enum: ["малый", "большой"], title: "Размер" });
  expect(await read(`${stand.url}/rules/${RULE}`)).toMatchObject({ name: "Код по заданию", enabled: false });

  // Длинный ход страницу не растягивает: шапка на месте
  expect(await page.evaluate("document.documentElement.scrollHeight - innerHeight")).toBeLessThanOrEqual(0);

  // «Отменить» возвращает и объект, и ход
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(main.getByLabel("Имя", { exact: true })).toHaveValue("Код по спецификации");
  await expect(params(page).getByRole("tab")).toHaveCount(2);
  await expect(params(page).locator('[role=tab][data-code="strict"]')).toBeVisible();
  expect(await read(`${stand.url}/rules/${RULE}`)).toMatchObject({ name: "Код по спецификации", enabled: true });
});

test("сценарий: «Сбросить» снимает правки объекта; занятый код получает номер", async ({ page, openApp }) => {
  await openApp(`#rule=${RULE}`, "agents");
  const name = section(page, "Сценарий").getByLabel("Имя", { exact: true });
  await name.fill("Другое");
  await addParam(page);
  await paramTitle(page).fill("subject");
  await expect(panel(page)).toHaveAttribute("data-code", "subject_2");
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  await expect(name).toHaveValue("Код по спецификации");
  await expect(params(page).getByRole("tab")).toHaveCount(2);
  await expect(plan(page)).toHaveCount(0);
});

test("сценарий без хода открывается, говорит об этом и правится", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await row(page, /^Исследование/).click();
  await expect(section(page, "Ход сценария")).toContainText("У сценария нет хода");
  await page.getByLabel("Описание").fill("Найти причину");
  await apply(page);
  const { properties } = await read<Saved>(`${stand.url}/units/work-task-research`);
  expect(properties["description"]).toBe("Найти причину");
});

test("задание: из хода сценария — в «Автоматизацию»; срок в минутах, где стоит", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  // Имена заданий приходят после карточки и сдвигают её: нажать после них
  await expect(page.getByText(/→ Задание «Написать код»/)).toBeVisible();
  await page.getByRole("link", { name: "Открыть задание" }).first().click();
  await expect(page.getByRole("heading", { name: "Написать код" })).toBeVisible();
  await expect(row(page, /^Написать код/)).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Время попытки, мин").fill("90");
  await apply(page);
  const { properties } = await read<Saved>(`${stand.url}/units/work-step-write`);
  expect(properties["timeoutSec"]).toBe(5400);
  await section(page, "Используется в сценариях и правилах")
    .getByRole("button", { name: "Код по спецификации" })
    .click();
  await expect(section(page, "Ход сценария")).toBeVisible();
});

test("все задания: поиск по пакету и переход", async ({ page, openApp }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await row(page, /^Задания/).click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(4);
  await page.getByPlaceholder("Имя, код или пакет").fill("codegen");
  await expect(table.getByRole("row")).toHaveCount(2);
  await table.getByRole("button", { name: "Написать код" }).click();
  await expect(page.getByLabel("Время попытки, мин")).toHaveValue("60");
});

test("система без сценариев: ни заданий, ни группы", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(row(page, /^Обзор/)).toBeVisible();
  await expect(row(page, /^По событию/)).toBeVisible();
  await expect(row(page, /^Задания/)).toHaveCount(0);
  await expect(row(page, /^Сценарии/)).toHaveCount(0);
});

test("поле объекта не записалось после хода: сказано, что сохранено; «Отменить» возвращает ход", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${RULE}`, "agents");
  const main = section(page, "Сценарий");
  await main.getByLabel("Описание").fill("Новое описание");
  await main.getByRole("switch", { name: "Включён" }).click();
  await page.route("**/units/work-task-codegen", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 403,
          contentType: "application/problem+json",
          body: '{"status":403,"code":"FORBIDDEN"}',
        })
      : route.fallback(),
  );
  await apply(page);
  await expect(page.getByText("ход сценария сохранён, поля сценария — нет")).toBeVisible();
  expect(await read(`${stand.url}/rules/${RULE}`)).toMatchObject({ enabled: false });
  // Правка поля осталась в черновике
  await expect(main.getByLabel("Описание")).toHaveValue("Новое описание");
  await expect(plan(page)).toBeVisible();
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(main.getByRole("switch", { name: "Включён" })).toBeChecked();
  expect(await read(`${stand.url}/rules/${RULE}`)).toMatchObject({ enabled: true });
});

test("правка полей ждёт: и пока объекты читаются, и по ссылке на другой сценарий", async ({ page, openApp }) => {
  await openApp(`#rule=${RULE}`, "agents");
  const text = section(page, "Сценарий").getByLabel("Описание");
  await text.fill("Черновик");
  await page.getByRole("tab", { name: "Журнал" }).click();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(text).toHaveValue("Черновик");
  // Сценарий без хода черновик не трогает
  await row(page, /^Исследование/).click();
  await expect(section(page, "Ход сценария")).toContainText("У сценария нет хода");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "«Код по спецификации»" }).click();
  await expect(text).toHaveValue("Черновик");
  // Сбросили — черновика нет ни у строки, ни у закрытия вкладки
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  await expect(text).toHaveValue("Написать и проверить правку");
  await expect(page.locator(".rl-chip")).toHaveCount(0);
});

test("сценарий без хода: список без значений не применить", async ({ page, openApp, stand }) => {
  await openApp("#scenario=work-task-research", "agents");
  await addParam(page);
  await panel(page).getByLabel("Тип").selectOption({ label: "список" });
  await plan(page).click();
  await expect(page.getByText(/с типом «список» нет значений/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await panel(page).getByLabel("Значения списка").fill("да\nнет");
  await apply(page);
  const { properties } = await read<Saved>(`${stand.url}/units/work-task-research`);
  expect(properties["paramsSchema"]).toMatchObject({ properties: { field_1: { enum: ["да", "нет"] } } });
});
