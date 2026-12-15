import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Замечания владельца контракта к сценариям и заданиям (запрос 2026-12-15-170604Z): по сценарию на пункт
test.use({ ui: "new" });
const RULE = "70000002-0000-4000-8000-000000000000";
const EVENT_RULE = "70000001-0000-4000-8000-000000000000";
const NAME = "Код по спецификации";

interface Unit {
  uid: string;
  version: string;
  name: string;
  kind: string;
  writable?: string[];
  properties: Record<string, unknown>;
  secrets?: Record<string, boolean>;
}
interface Rule {
  id: string;
  name: string;
  start: string;
  logOnly: boolean;
  mute: unknown;
}
interface Kind {
  kind: string;
  capabilities: string[];
  schema: { properties: Record<string, unknown> };
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rules = async (url: string) => {
  const list = await read<Rule[] | { items: Rule[] }>(`${url}/rules`);
  return Array.isArray(list) ? list : list.items;
};
const ruleOf = async (url: string, id: string) => (await rules(url)).find((r) => r.id === id);

const shot = async (page: Page, name: string) => {
  if (process.env["SHOT"]) await page.screenshot({ path: `${process.env["SHOT"]}${name}.png` });
};
const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem", { name });
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
async function apply(page: Page) {
  await plan(page).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function start(page: Page, what: string) {
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: what, exact: true }).click();
}
/** Отметить оба правила и открыть действие над ними */
async function forBoth(page: Page, action: RegExp, scenario = NAME) {
  for (const name of ["Агент упал — перезапустить", scenario])
    await page.getByRole("checkbox", { name: new RegExp(name) }).click();
  await row(page, new RegExp(scenario)).click({ button: "right" });
  await page.getByRole("menuitem", { name: action }).click();
}
/** Система с другими ответами: правит JSON перед тем, как его увидит консоль */
async function patched(page: Page, url: RegExp, change: (body: never) => void) {
  await page.route(url, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    const body: unknown = await res.json();
    change(body as never);
    await route.fulfill({ response: res, json: body });
  });
}

test("1. «Запустить правило»: сценария в списке нет", async ({ page, openApp }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await page
    .getByRole("combobox", { name: /Добавить/ })
    .last()
    .selectOption({ label: "Запустить правило" });
  // Само это правило и сценарии не подходят: остаётся другое обычное правило
  const target = page.getByRole("combobox", { name: "Правило", exact: true });
  await expect(target).toBeVisible();
  await expect(target.locator("option")).toHaveText([/.*/, "Агент упал — разобрать сбой"]);
});

test("2. «Только журнал» и «Приглушить» для нескольких: сценарий пропущен, причина названа", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await forBoth(page, /^Только журнал/);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("row", { name: new RegExp(NAME) })).toContainText(
    "пропущено: запуски сценария просто ждали бы",
  );
  await shot(page, "2-state");
  await dialog.getByRole("button", { name: /1/ }).click();
  await expect.poll(async () => (await ruleOf(stand.url, EVENT_RULE))?.logOnly).toBe(true);
  expect((await ruleOf(stand.url, RULE))?.logOnly).toBe(false);

  await forBoth(page, /^Приглушить/);
  await expect(dialog).toContainText("Приглушить: 1 правило");
  await expect(dialog).toContainText("Консоль пропустит сценарии");
  await shot(page, "2-mute");
  await dialog.getByRole("button", { name: "Приглушить", exact: true }).click();
  await expect.poll(async () => (await ruleOf(stand.url, EVENT_RULE))?.mute).toBeTruthy();
  expect((await ruleOf(stand.url, RULE))?.mute).toBeNull();
});

test("3. Система без повтора и заданий: этих действий на экране нет", async ({ page, openApp }) => {
  let declared = ["ask", "runWork"];
  await patched(page, /\/reference(\?|$)/, (body: { ruleControls: { control: string }[] }) => {
    body.ruleControls = body.ruleControls.filter((c) => declared.includes(c.control));
  });
  await openApp(`#rule=${RULE}`, "agents");
  const flow = section(page, "Ход сценария");
  await expect(flow.getByRole("combobox").first()).toBeVisible();
  await expect(flow.getByRole("button", { name: /В повтор/ })).toHaveCount(0);
  await expect(flow.locator("option[value=continue]:not(:checked), option[value=break]:not(:checked)")).toHaveCount(0);
  await expect(flow.locator("option", { hasText: "Новое задание…" })).not.toHaveCount(0);

  declared = ["ask"];
  await page.reload();
  await expect(flow.getByRole("combobox").first()).toBeVisible();
  await expect(flow.locator("option", { hasText: "Новое задание…" })).toHaveCount(0);
  await page.getByRole("button", { name: "Задание и другое" }).click();
  await expect(page.getByRole("menuitem", { name: "Задание", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Сценарий", exact: true })).toHaveCount(0);
});

test("4. Поля вне Unit.writable закрыты", async ({ page, openApp }) => {
  await patched(page, /\/units(\/|\?)/, (body: { items?: Unit[] } & Partial<Unit>) => {
    for (const u of body.items ?? [body as Unit])
      if (u.kind === "work.task" || u.kind === "work.step") u.writable = ["name", "description"];
  });
  await openApp(`#rule=${RULE}`, "agents");
  const launch = section(page, "Что задают при запуске");
  await expect(launch.getByRole("button", { name: "Поле", exact: true })).toBeDisabled();
  await expect(section(page, "Сценарий").getByLabel("Описание")).toBeEditable();
  await page
    .getByRole("button", { name: "Открыть задание" })
    .first()
    .or(page.getByRole("link", { name: "Открыть задание" }).first())
    .click();
  await expect(page.getByLabel("Время попытки, мин")).toBeDisabled();
  await expect(page.getByLabel("Описание")).toBeEditable();
});

test("5. «Дублировать» берёт и то, что форма не рисует, и план это называет", async ({ page, openApp }) => {
  const models = { write: "opus", check: "sonnet" };
  await patched(page, /\/kinds(\?|$)/, ({ items }: { items: Kind[] }) => {
    const kind = items.find((k) => k.kind === "work.task");
    if (kind)
      kind.schema.properties["stepModelOverrides"] = {
        type: "object",
        additionalProperties: { type: "string" },
        "x-label": { text: "Модели шагов", lang: "ru" },
      };
    if (kind)
      kind.schema.properties["token"] = { type: "string", writeOnly: true, "x-label": { text: "Ключ", lang: "ru" } };
  });
  await patched(page, /\/units\?.*work\.task/, (body: { items?: Unit[] }) => {
    for (const u of body.items ?? [])
      if (u.name === NAME) {
        u.properties["stepModelOverrides"] = models;
        u.secrets = { token: true };
      }
  });
  await page.route("**/units/validate", (route) => route.fulfill({ json: { items: [{ ok: true }] } }));
  await openApp(`#rule=${RULE}`, "agents");
  await row(page, new RegExp(NAME)).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Дублировать" }).click();
  await section(page, "Сценарий").getByLabel(/^Код/).fill("agt.copy");
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Модели шагов");
  await expect(dialog).toContainText("Секретные поля в копию не попали, ввести их заново: «Ключ».");
  await shot(page, "5-plan");
  const sent = page.waitForRequest((r) => r.method() === "POST" && /\/units$/.test(new URL(r.url()).pathname));
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  const body = (await sent).postDataJSON() as { items: { properties: Record<string, unknown> }[] };
  expect(body.items[0]?.properties["stepModelOverrides"]).toEqual(models);
});

test("6. Вид сценария не удаляют: «Удалить» нет, в окне для нескольких сценарий остаётся", async ({
  page,
  openApp,
}) => {
  await patched(page, /\/kinds(\?|$)/, ({ items }: { items: Kind[] }) => {
    for (const k of items) if (k.kind === "work.task") k.capabilities = k.capabilities.filter((c) => c !== "delete");
  });
  await openApp(`#rule=${RULE}`, "agents");
  await row(page, new RegExp(NAME)).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Дублировать" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Удалить" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await forBoth(page, /^Удалить/);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Система не удаляет эти сценарии");
  await expect(dialog).toContainText(NAME);
  await shot(page, "6-delete");
  await dialog.getByRole("textbox").fill("1");
  await expect(dialog.getByRole("button", { name: "Удалить", exact: true })).toBeEnabled();
});

test("7. Значение с запятой остаётся одним", async ({ page, openApp, stand }) => {
  await openApp("#scenario=work-task-research", "agents");
  const field = page.getByRole("group", { name: "Поле 1", exact: true });
  await page.getByRole("button", { name: "Поле", exact: true }).click();
  await field.getByLabel("Тип").selectOption({ label: "список" });
  const options = field.getByLabel("Значения списка");
  await options.pressSequentially("Москва, центр");
  await options.press("Enter");
  await options.pressSequentially("Москва");
  await shot(page, "7-lines");
  await apply(page);
  const saved = async () => (await read<Unit>(`${stand.url}/units/work-task-research`)).properties["paramsSchema"];
  expect(await saved()).toMatchObject({ properties: { field_1: { enum: ["Москва, центр", "Москва"] } } });
  await expect(options).toHaveValue("Москва, центр\nМосква");
  await options.fill("Москва, центр\nМосква!");
  await apply(page);
  expect(await saved()).toMatchObject({ properties: { field_1: { enum: ["Москва, центр", "Москва!"] } } });
});

test("8. Имя объекта — одно на всех экранах", async ({ page, openApp, stand }) => {
  const renamed = "Код по новой спецификации";
  await openApp("", "agents");
  const unit = await read<Unit>(`${stand.url}/units/work-task-codegen`);
  // Как в «Оборудовании»: меняется только объект, правило остаётся с прежним именем
  const res = await fetch(`${stand.url}/units/${unit.uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${unit.version}"` },
    body: JSON.stringify({ name: renamed }),
  });
  expect(res.ok).toBe(true);
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(row(page, new RegExp(renamed))).toBeVisible();
  expect((await ruleOf(stand.url, RULE))?.name).toBe(NAME);
  await expect(page.getByText(NAME, { exact: true })).toHaveCount(0);
  await forBoth(page, /^Выключить/, renamed);
  await expect(page.getByRole("dialog").getByRole("row", { name: new RegExp(renamed) })).toBeVisible();
});

test("9. Ответ о создании хода потерялся: сценарий создан, второго хода нет", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  let sent = 0;
  await page.route(/\/rules$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent++;
    await route.fetch();
    return route.abort();
  });
  await start(page, "Сценарий");
  const main = section(page, "Сценарий");
  await main.getByLabel(/^Имя/).fill("Разбор жалоб");
  await main.getByLabel(/^Код/).fill("agt.claims");
  await section(page, "Ход сценария")
    .getByRole("combobox", { name: /^Добавить/ })
    .last()
    .selectOption({ label: "Написать код" });
  await apply(page);
  await expect(page.getByRole("heading", { level: 1 }).filter({ hasText: /Разбор жалоб$/ })).toBeVisible();
  const scenario = async () =>
    (await read<{ items: Unit[] }>(`${stand.url}/units?kind=work.task`)).items.find((u) => u.name === "Разбор жалоб");
  await expect.poll(async () => (await scenario())?.uid).toBeTruthy();
  expect(sent).toBe(1);
  const made = (await rules(stand.url)).filter((r) => r.name === "Разбор жалоб");
  expect(made).toHaveLength(1);
  expect((await scenario())?.properties["scenarioId"]).toBe(made[0]?.id);
});

test("9. Связь пропала сразу после хода: повтор с другим именем берёт тот же ход", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}`, "agents");
  await start(page, "Сценарий");
  const main = section(page, "Сценарий");
  await main.getByLabel(/^Имя/).fill("Разбор жалоб");
  await main.getByLabel(/^Код/).fill("agt.claims");
  await section(page, "Ход сценария")
    .getByRole("combobox", { name: /^Добавить/ })
    .last()
    .selectOption({ label: "Написать код" });
  let offline = false;
  await page.route(/\/(units|rules|objects)/, async (route) => {
    if (offline) return route.abort();
    if (route.request().method() === "POST" && /\/rules$/.test(route.request().url())) {
      const res = await route.fetch();
      offline = true;
      return route.fulfill({ response: res });
    }
    return route.fallback();
  });
  await apply(page);
  await expect(page.getByText(/его ход остался в списке сценариев/)).toBeVisible();
  offline = false;
  await main.getByLabel(/^Имя/).fill("Разбор обращений");
  await apply(page);
  await expect(page.getByRole("heading", { level: 1 }).filter({ hasText: /Разбор обращений$/ })).toBeVisible();
  const made = (await rules(stand.url)).filter((r) => /^Разбор (жалоб|обращений)$/.test(r.name));
  expect(made.map((r) => r.name)).toEqual(["Разбор обращений"]);
  const { items } = await read<{ items: Unit[] }>(`${stand.url}/units?kind=work.task`);
  expect(items.filter((u) => u.properties["scenarioId"] === made[0]?.id).map((u) => u.name)).toEqual([
    "Разбор обращений",
  ]);
});
