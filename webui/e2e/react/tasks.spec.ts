import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Задания в «Автоматизации»: список, карточка, создание, копия, удаление. В старой консоли их нет
test.use({ ui: "new" });
const WRITE = "#task=work-step-write";

const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem", { name });
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const field = (page: Page, n: number) => page.getByRole("group", { name: `Поле ${n}`, exact: true });
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
const applyIn = (page: Page) => page.getByRole("dialog").getByRole("button", { name: /^Применить/ });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1 }).filter({ hasText: new RegExp(`${name.replace(/[()]/g, "\\$&")}$`) });

async function apply(page: Page) {
  await plan(page).click();
  await applyIn(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function start(page: Page, what: string) {
  await page.getByRole("button", { name: "Задание и другое" }).click();
  await page.getByRole("menuitem", { name: what, exact: true }).click();
}
async function more(page: Page, what: string) {
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: what }).click();
}

interface Unit {
  uid: string;
  version: string;
  name: string;
  kind: string;
  domainId: string;
  writable?: string[];
  properties: Record<string, unknown>;
  secrets?: Record<string, boolean>;
}
interface Kind {
  kind: string;
  implements?: string[];
  schema: { properties: Record<string, unknown> };
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const tasks = async (url: string) => (await read<{ items: Unit[] }>(`${url}/units?kind=work.step`)).items;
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

test("слева — задания и группы правил; сценариев, запусков и пакетов нет", async ({ page, openApp }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  const group = row(page, /^По событию/);
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, /^Задания/)).toContainText("5");
  await expect(row(page, /Код по спецификации|^Сценарии|^Исследование/)).toHaveCount(0);
  await page.getByRole("button", { name: "Задание и другое" }).click();
  await expect(page.getByRole("menuitem", { name: "Задание", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /сценарий|пакет/i })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await group.click();
  await expect(row(page, /перезапустить/)).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(group).toHaveAttribute("aria-expanded", "false");
});

test("все задания: поиск по пакету, срок в минутах", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await row(page, /^Задания/).click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(6);
  await page.getByPlaceholder("Имя, код или пакет").fill("codegen");
  await expect(table.getByRole("row")).toHaveCount(2);
  await table.getByRole("button", { name: "Написать код" }).click();
  await expect(page.getByLabel("Время попытки, мин")).toHaveValue("60");
  await page.getByLabel("Время попытки, мин").fill("90");
  await apply(page);
  expect((await read<Unit>(`${stand.url}/units/work-step-write`)).properties["timeoutSec"]).toBe(5400);
});

test("система не объявила задания: кнопка и меню прежние, строки нет", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(page.getByRole("button", { name: "Правило", exact: true })).toBeVisible();
  await expect(row(page, /^По событию/)).toBeVisible();
  await expect(row(page, /^Задания/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Задание и другое" })).toHaveCount(0);
  await row(page, /^Режимы/).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Новое правило" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /сценарий|задание|режим/i })).toHaveCount(0);
});

test("система объявила задания, но их ещё нет: строка есть, первое можно создать", async ({ page, openApp }) => {
  await patched(page, /\/units\?.*work\.step/, (body: { items: Unit[] }) => void (body.items = []));
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await row(page, /^Задания/).click();
  await expect(page.getByText("Заданий нет")).toBeVisible();
  await start(page, "Задание");
  await expect(heading(page, "Новое задание")).toBeVisible();
});

test("новое задание: занятый код не принимается, срок — в минутах, «Отменить» убирает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(WRITE, "agents");
  const taken = (await tasks(stand.url)).find((u) => u.name === "Написать код");
  await start(page, "Задание");
  await plan(page).click();
  await expect(page.getByRole("dialog")).toContainText("Ввести имя");
  await expect(applyIn(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByLabel(/^Имя/).fill("Собрать отчёт");
  await page.getByLabel(/^Код/).fill(String(taken?.properties["code"]));
  await expect(page.getByText("Этот код занят: «Написать код»").first()).toBeVisible();
  await page.getByLabel(/^Код/).fill("agt.report");
  await page.getByLabel("Время попытки, мин").fill("15");
  await page.getByRole("checkbox", { name: "успех" }).check();
  const params = section(page, "Параметры задания").getByRole("button", { name: "Поле", exact: true });
  await params.click();
  await field(page, 1).getByLabel("Название").fill("Отдел");
  await params.click();
  await field(page, 2).getByLabel("Тип").selectOption({ label: "список" });
  // Список без значений применить нельзя
  await plan(page).click();
  await expect(page.getByRole("dialog")).toContainText("Параметр «Отдел»");
  await expect(page.getByRole("dialog")).toContainText("добавить значения списка");
  await expect(applyIn(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  // Значение с запятой остаётся одним
  await field(page, 2).getByLabel("Значения списка").fill("Москва, центр\nМосква");
  await apply(page);
  await expect(heading(page, "Собрать отчёт")).toBeVisible();
  const made = (await tasks(stand.url)).find((u) => u.name === "Собрать отчёт");
  expect(made?.properties).toMatchObject({
    code: "agt.report",
    timeoutSec: 900,
    outcomes: ["ok"],
    paramsSchema: { properties: { field_1: { title: "Отдел" }, field_2: { enum: ["Москва, центр", "Москва"] } } },
  });
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(row(page, /Собрать отчёт/)).toHaveCount(0);
  expect((await tasks(stand.url)).map((u) => u.name)).not.toContain("Собрать отчёт");
});

test("черновик задания ждёт на других страницах; переход к правилу спрашивает", async ({ page, openApp }) => {
  await openApp(WRITE, "agents");
  await start(page, "Задание");
  await page.getByLabel(/^Имя/).fill("Подождёт");
  await row(page, /^Обзор/).click();
  await row(page, /Подождёт/).click();
  await expect(page.getByLabel(/^Имя/)).toHaveValue("Подождёт");
  await row(page, /перезапустить/).click();
  await expect(page.getByRole("dialog")).toContainText("«Подождёт» ещё не в системе");
  await page.getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(row(page, /Подождёт/)).toHaveCount(0);
});

test("«Дублировать» берёт и то, что форма не рисует, и план это называет", async ({ page, openApp }) => {
  const models = { write: "opus", check: "sonnet" };
  await patched(page, /\/kinds(\?|$)/, ({ items }: { items: Kind[] }) => {
    const label = (text: string) => ({ "x-label": { text, lang: "ru" } });
    const props = items.find((k) => k.kind === "work.step")?.schema.properties ?? {};
    const map = { type: "object", additionalProperties: { type: "string" } };
    props["stepModelOverrides"] = { ...map, ...label("Модели шагов") };
    props["token"] = { type: "string", writeOnly: true, ...label("Ключ") };
  });
  await patched(page, /\/units\?.*work\.step/, (body: { items?: Unit[] }) => {
    for (const u of body.items ?? [])
      if (u.name === "Написать код") {
        u.properties["stepModelOverrides"] = models;
        u.secrets = { token: true };
      }
  });
  await page.route("**/units/validate", (route) => route.fulfill({ json: { items: [{ ok: true }] } }));
  await openApp(WRITE, "agents");
  await more(page, "Дублировать");
  await expect(page.getByLabel(/^Имя/)).toHaveValue("Написать код (копия)");
  await expect(page.getByLabel(/^Код/)).toHaveValue("");
  await page.getByLabel(/^Код/).fill("agt.copy");
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Модели шагов");
  await expect(dialog).toContainText("Секретные поля в копию не попали, ввести их заново: «Ключ».");
  const sent = page.waitForRequest((r) => r.method() === "POST" && /\/units$/.test(new URL(r.url()).pathname));
  await applyIn(page).click();
  const body = (await sent).postDataJSON() as { items: { properties: Record<string, unknown> }[] };
  expect(body.items[0]?.properties["stepModelOverrides"]).toEqual(models);
});

test("занятое задание не удалить: названа причина; свободное — можно", async ({ page, openApp, stand }) => {
  await openApp(WRITE, "agents");
  // Сценарий задачи страницы не имеет: имя есть, ссылки нет
  const uses = section(page, "Используется в правилах");
  await expect(uses).toContainText("Код по спецификации");
  await expect(uses.getByRole("button", { name: "Код по спецификации" })).toHaveCount(0);
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  const item = page.getByRole("menuitem", { name: /^Удалить…/ });
  await expect(item).toContainText("Сначала убрать отсюда: Код по спецификации");
  await expect(item).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("menuitem").first().waitFor({ state: "detached" });
  await more(page, "Дублировать");
  await page.getByLabel(/^Код/).fill("agt.write2");
  await apply(page);
  await expect(heading(page, "Написать код (копия)")).toBeVisible();
  await more(page, "Удалить…");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(row(page, /Написать код \(копия\)/)).toHaveCount(0, { timeout: 15_000 });
  expect((await tasks(stand.url)).map((u) => u.name)).not.toContain("Написать код (копия)");
});

test("меню правой кнопки создаёт объект своей строки; режим — сразу", async ({ page, openApp, stand }) => {
  await openApp(WRITE, "agents");
  const modes = async () => (await read<{ items: unknown[] }>(`${stand.url}/modes`)).items.length;
  const before = await modes();
  await row(page, /^Задания/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Новое задание" }).click();
  await expect(heading(page, "Новое задание")).toBeVisible();
  await row(page, /^Режимы/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Новый режим" }).click();
  await expect.poll(modes).toBe(before + 1);
});

test("ответ о создании потерялся: задание считается созданным, второго нет", async ({ page, openApp, stand }) => {
  await openApp(WRITE, "agents");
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
  expect((await tasks(stand.url)).filter((u) => u.name === "Собрать отчёт")).toHaveLength(1);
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
  const [near] = await tasks(stand.url);
  const copy = row(page, /Лишнее \(копия\)/);
  const spare = async () => {
    const item = { kind: "work.step", name: "Лишнее", parentId: null, properties: { code: "agt.x" } };
    await post("/units", { items: [{ ...item, domainId: near?.domainId }] });
    // Созданное мимо консоли список покажет при новом чтении
    await page.reload();
    await expect(page.getByRole("button", { name: "Ещё", exact: true })).toBeVisible();
    await row(page, /^Лишнее/).click();
    await more(page, "Дублировать");
    await expect(copy).toBeVisible();
  };
  const drop = async () => {
    const unit = (await tasks(stand.url)).find((u) => u.name === "Лишнее");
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

test("поля вне Unit.writable закрыты", async ({ page, openApp }) => {
  await patched(page, /\/units(\/|\?)/, (body: { items?: Unit[] } & Partial<Unit>) => {
    for (const u of body.items ?? [body as Unit]) if (u.kind === "work.step") u.writable = ["name", "description"];
  });
  await openApp(WRITE, "agents");
  await expect(page.getByLabel("Время попытки, мин")).toBeDisabled();
  await expect(page.getByLabel("Описание")).toBeEditable();
});
