import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Создание, копия и удаление сценариев и заданий в «Автоматизации» (из прототипа 159). В старой консоли их нет
test.use({ ui: "new" });
const RULE = "70000002-0000-4000-8000-000000000000";

const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem", { name });
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
const applyIn = (page: Page) => page.getByRole("dialog").getByRole("button", { name: /^Применить/ });
// Перед именем заголовок и строка называют состояние
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1 }).filter({ hasText: new RegExp(`${name.replace(/[()]/g, "\\$&")}$`) });
const undo = (page: Page) => page.getByRole("button", { name: "Отменить", exact: true });

async function start(page: Page, what: string) {
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: what, exact: true }).click();
}
async function apply(page: Page) {
  await plan(page).click();
  await applyIn(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function pickTask(page: Page, label: string) {
  await section(page, "Ход сценария")
    .getByRole("combobox", { name: /^Добавить/ })
    .last()
    .selectOption({ label });
}
/** Подтвердить удаление и дождаться конца отсчёта */
async function confirmDelete(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

interface Unit {
  uid: string;
  version: string;
  name: string;
  properties: Record<string, unknown>;
}
interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  start: string;
  steps: unknown[];
}
async function read<T>(url: string): Promise<T> {
  return (await (await fetch(url)).json()) as T;
}
const units = async (url: string, kind: string) => (await read<{ items: Unit[] }>(`${url}/units?kind=${kind}`)).items;
const rules = async (url: string) => {
  const list = await read<Rule[] | { items: Rule[] }>(`${url}/rules`);
  return (Array.isArray(list) ? list : list.items).filter((r) => r.start === "work");
};

test("сценарий: поля, ход и поля запуска создаёт один план; «Отменить» убирает всё", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${RULE}`, "agents");
  await start(page, "Сценарий");
  await expect(heading(page, "Новый сценарий")).toBeVisible();
  // Без имени, кода и хода применить нельзя
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Ввести имя");
  await expect(dialog).toContainText("Ввести код");
  await expect(dialog).toContainText("Добавить в ход сценария хотя бы одно задание или действие");
  await expect(applyIn(page)).toBeDisabled();
  await page.keyboard.press("Escape");

  const main = section(page, "Сценарий");
  await main.getByLabel(/^Имя/).fill("Разбор жалоб");
  await main.getByLabel(/^Код/).fill("agt.claims");
  await main.getByLabel("Описание").fill("Разобрать и ответить");
  await main.getByRole("switch", { name: "Включён" }).click();
  await pickTask(page, "Написать код");
  await section(page, "Что задают при запуске").getByRole("button", { name: "Поле", exact: true }).click();
  await page.locator(".agt-ptabs").getByLabel("Название").fill("Клиент");
  await plan(page).click();
  await expect(dialog).toContainText("Будет создан сценарий «Разбор жалоб»");
  await expect(dialog).toContainText("agt.claims");
  await applyIn(page).click();
  await expect(dialog).toHaveCount(0);
  await expect(heading(page, "Разбор жалоб")).toBeVisible();
  await expect(row(page, /Разбор жалоб/)).toHaveAttribute("aria-selected", "true");

  const unit = (await units(stand.url, "work.task")).find((u) => u.name === "Разбор жалоб");
  expect(unit?.properties).toMatchObject({
    code: "agt.claims",
    description: "Разобрать и ответить",
    paramsSchema: { properties: { klient: { type: "string", title: "Клиент" } } },
  });
  const rule = (await rules(stand.url)).find((r) => r.id === unit?.properties["scenarioId"]);
  expect(rule).toMatchObject({ name: "Разбор жалоб", enabled: true, steps: [{ kind: "work-step-write" }] });

  await undo(page).click();
  await expect(row(page, /Разбор жалоб/)).toHaveCount(0);
  expect((await units(stand.url, "work.task")).map((u) => u.name)).not.toContain("Разбор жалоб");
  expect((await rules(stand.url)).map((r) => r.name)).not.toContain("Разбор жалоб");
});

test("задание: занятый код не принимается, срок — в минутах", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  const taken = (await units(stand.url, "work.step")).find((u) => u.name === "Написать код");
  await start(page, "Задание");
  await page.getByLabel(/^Имя/).fill("Собрать отчёт");
  await page.getByLabel(/^Код/).fill(String(taken?.properties["code"]));
  await expect(page.getByText("Этот код занят: «Написать код»").first()).toBeVisible();
  await plan(page).click();
  await expect(applyIn(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByLabel(/^Код/).fill("agt.report");
  await page.getByLabel("Время попытки, мин").fill("15");
  // Исходы — кнопки: щелчок принимает подпись, сам флажок под ней
  await page.locator("label.chk", { hasText: "успех" }).click();
  await expect(page.getByRole("checkbox", { name: "успех" })).toBeChecked();
  await section(page, "Параметры задания").getByRole("button", { name: "Поле", exact: true }).click();
  await page.locator(".agt-ptabs").getByLabel("Название").fill("Отдел");
  await plan(page).click();
  await expect(page.getByRole("dialog")).toContainText("Параметр «Отдел»");
  await page.keyboard.press("Escape");
  await apply(page);
  await expect(heading(page, "Собрать отчёт")).toBeVisible();
  const made = (await units(stand.url, "work.step")).find((u) => u.name === "Собрать отчёт");
  expect(made?.properties).toMatchObject({
    code: "agt.report",
    timeoutSec: 900,
    outcomes: ["ok"],
    paramsSchema: { properties: { otdel: { title: "Отдел" } } },
  });
  // Новое задание сразу ставят в сценарий
  await row(page, /Код по спецификации/).click();
  await pickTask(page, "Собрать отчёт");
  await expect(plan(page)).toBeVisible();
});

test("«Дублировать»: имя с «(копия)», код пустой, сценарий выключен", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Дублировать" }).click();
  const main = section(page, "Сценарий");
  await expect(main.getByLabel(/^Имя/)).toHaveValue("Код по спецификации (копия)");
  await expect(main.getByLabel(/^Код/)).toHaveValue("");
  await expect(main.getByRole("switch", { name: "Включён" })).not.toBeChecked();
  await main.getByLabel(/^Код/).fill("agt.copy");
  await apply(page);
  await expect(heading(page, "Код по спецификации (копия)")).toBeVisible();
  const all = await rules(stand.url);
  const copy = all.find((r) => r.name.endsWith("(копия)"));
  expect(copy?.enabled).toBe(false);
  expect(copy?.steps).toEqual(all.find((r) => r.id === RULE)?.steps);
});

test("удалить сценарий: нет ни объекта, ни хода, задания остались", async ({ page, openApp, stand }) => {
  const steps = 3;
  await openApp(`#rule=${RULE}`, "agents");
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Удалить…" }).click();
  await expect(page.getByRole("dialog")).toContainText("Удалить сценарий?");
  await expect(page.getByRole("dialog")).toContainText("Останутся: задания");
  await confirmDelete(page);
  // Пока идёт отсчёт, поля объекта тоже не правят
  await expect(section(page, "Сценарий").getByLabel("Описание")).toBeDisabled();
  await expect(row(page, /Код по спецификации/)).toHaveCount(0, { timeout: 15_000 });
  expect((await units(stand.url, "work.task")).map((u) => u.uid)).not.toContain("work-task-codegen");
  expect(await rules(stand.url)).toEqual([]);
  expect(await units(stand.url, "work.step")).toHaveLength(steps);
});

test("задание в сценарии не удалить: названа причина; свободное — можно", async ({ page, openApp, stand }) => {
  await openApp("#task=work-step-write", "agents");
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  const item = page.getByRole("menuitem", { name: /^Удалить…/ });
  await expect(item).toContainText("Сначала убрать отсюда: Код по спецификации");
  await expect(item).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.getByRole("menuitem").first().waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Дублировать" }).click();
  await page.getByLabel(/^Код/).fill("agt.write2");
  await apply(page);
  await expect(heading(page, "Написать код (копия)")).toBeVisible();
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Удалить…" }).click();
  await confirmDelete(page);
  await expect(row(page, /Написать код \(копия\)/)).toHaveCount(0, { timeout: 15_000 });
  expect((await units(stand.url, "work.step")).map((u) => u.name)).not.toContain("Написать код (копия)");
});

test("объект не создан — хода на сервере не остаётся, черновик ждёт", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  const before = (await rules(stand.url)).length;
  await start(page, "Сценарий");
  const main = section(page, "Сценарий");
  await main.getByLabel(/^Имя/).fill("Не выйдет");
  await main.getByLabel(/^Код/).fill("agt.no");
  await pickTask(page, "Написать код");
  await page.route(/\/units$/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 403,
          contentType: "application/problem+json",
          body: '{"status":403,"code":"FORBIDDEN"}',
        })
      : route.fallback(),
  );
  await apply(page);
  await expect(main.getByLabel(/^Имя/)).toHaveValue("Не выйдет");
  await expect.poll(async () => (await rules(stand.url)).length).toBe(before);
  expect((await units(stand.url, "work.task")).map((u) => u.name)).not.toContain("Не выйдет");
  // Помеха ушла — тот же черновик применяется
  await page.unroute(/\/units$/);
  await apply(page);
  await expect(heading(page, "Не выйдет")).toBeVisible();
  expect(await rules(stand.url)).toHaveLength(before + 1);
});

test("черновик ждёт на других страницах; переход к правилу спрашивает", async ({ page, openApp }) => {
  await openApp(`#rule=${RULE}`, "agents");
  await start(page, "Сценарий");
  await section(page, "Сценарий").getByLabel(/^Имя/).fill("Подождёт");
  await row(page, /^Обзор/).click();
  await row(page, /Подождёт/).click();
  await expect(section(page, "Сценарий").getByLabel(/^Имя/)).toHaveValue("Подождёт");
  await row(page, /^Обзор/).click();
  await start(page, "Сценарий");
  await expect(section(page, "Сценарий").getByLabel(/^Имя/)).toHaveValue("Подождёт");
  await row(page, /Код по спецификации/).click();
  await expect(page.getByRole("dialog")).toContainText("«Подождёт» ещё не в системе");
  await page.getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(row(page, /Подождёт/)).toHaveCount(0);
});

test("меню правой кнопки создаёт объект своей строки; режим — сразу", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  const before = (await read<{ items: unknown[] }>(`${stand.url}/modes`)).items.length;
  await row(page, /^Задания/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Новое задание" }).click();
  await expect(heading(page, "Новое задание")).toBeVisible();
  await row(page, /^Режимы/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Новый режим" }).click();
  await expect.poll(async () => (await read<{ items: unknown[] }>(`${stand.url}/modes`)).items.length).toBe(before + 1);
});

test("система без сценариев и скриптов: кнопка и меню прежние", async ({ page, openApp }) => {
  await openApp("", "one-domain");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(page.getByRole("button", { name: "Правило", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Сценарий и другое" })).toHaveCount(0);
  await row(page, /^Режимы/).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Новое правило" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /сценарий|задание|режим/i })).toHaveCount(0);
});

test("задания ещё нет: заводят из хода, черновик сценария остаётся", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  await start(page, "Сценарий");
  const main = section(page, "Сценарий");
  await main.getByLabel(/^Имя/).fill("Разбор жалоб");
  await main.getByLabel(/^Код/).fill("agt.claims");
  await pickTask(page, "Новое задание…");
  const dialog = page.getByRole("dialog", { name: "Новое задание" });
  const create = dialog.getByRole("button", { name: "Создать", exact: true });
  await expect(create).toBeDisabled();
  await expect(dialog).toContainText("Ввести имя. Ввести код");
  await dialog.getByLabel(/^Имя/).fill("Собрать материалы");
  await dialog.getByLabel(/^Код/).fill("agt.collect");
  await dialog.getByLabel("Время попытки, мин").fill("20");
  await create.click();
  await expect(dialog).toHaveCount(0);
  // Созданное сразу стоит в ходе, набранное на месте
  const item = section(page, "Ход сценария").getByRole("group", { name: "Пункт 1", exact: true });
  await expect(item.getByRole("combobox").first().locator("option:checked")).toHaveText("Собрать материалы");
  await expect(main.getByLabel(/^Имя/)).toHaveValue("Разбор жалоб");
  // Из меню «Сценарий и другое» — то же окно: черновик цел
  await start(page, "Задание");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
  await apply(page);
  await expect(heading(page, "Разбор жалоб")).toBeVisible();
  const made = (await units(stand.url, "work.step")).find((u) => u.name === "Собрать материалы");
  expect(made?.properties).toEqual({ code: "agt.collect", timeoutSec: 1200 });
  expect((await rules(stand.url)).find((r) => r.name === "Разбор жалоб")?.steps).toEqual([
    { control: "runWork", kind: made?.uid },
  ]);
});

test("ответ о создании потерялся: задание считается созданным, второго нет", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  await start(page, "Задание");
  await page.getByLabel(/^Имя/).fill("Собрать отчёт");
  await page.getByLabel(/^Код/).fill("agt.report");
  await page.route(/\/units$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    return route.abort();
  });
  await apply(page);
  await expect(heading(page, "Собрать отчёт")).toBeVisible();
  expect((await units(stand.url, "work.step")).filter((u) => u.name === "Собрать отчёт")).toHaveLength(1);
});

test("копируемое удалили: нетронутой копии больше нет, правленая остаётся", async ({ page, openApp, stand }) => {
  await openApp("#task=work-step-triage", "agents");
  const post = async (path: string, body: object) => {
    const res = await fetch(`${stand.url}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), ...body }),
    });
    expect(res.ok).toBe(true);
  };
  const [near] = (await read<{ items: { domainId: string }[] }>(`${stand.url}/units?kind=work.step`)).items;
  const copy = row(page, /Лишнее \(копия\)/);
  const spare = async () => {
    const item = { kind: "work.step", name: "Лишнее", parentId: null, properties: { code: "agt.x" } };
    await post("/units", { items: [{ ...item, domainId: near?.domainId }] });
    // Созданное мимо консоли список покажет при новом чтении
    await page.reload();
    await expect(page.getByRole("button", { name: "Ещё", exact: true })).toBeVisible();
    await row(page, /^Лишнее/).click();
    await page.getByRole("button", { name: "Ещё", exact: true }).click();
    await page.getByRole("menuitem", { name: "Дублировать" }).click();
    await expect(copy).toBeVisible();
  };
  const drop = async () => {
    const unit = (await units(stand.url, "work.step")).find((u) => u.name === "Лишнее");
    await post("/objects/delete", { items: [{ id: unit?.uid, version: unit?.version }] });
  };
  await spare();
  await drop();
  await expect(row(page, /Лишнее/)).toHaveCount(0);
  await spare();
  await page.getByLabel(/^Код/).fill("agt.y");
  await drop();
  await expect(row(page, /^Лишнее [^(]/)).toHaveCount(0);
  await expect(page.getByLabel(/^Код/)).toHaveValue("agt.y");
  await apply(page);
  await expect(heading(page, "Лишнее (копия)")).toBeVisible();
});
