import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Задание — действие обычного правила (reference.ruleControls[].starts). В старой консоли его нет
test.use({ ui: "new" });
const EVENT_RULE = "70000001-0000-4000-8000-000000000000";

const add = (page: Page) => page.getByRole("combobox", { name: "Добавить действие", exact: true });
const step = (page: Page, n: number) => page.getByRole("group", { name: `Действие ${n}`, exact: true });
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
async function apply(page: Page) {
  await plan(page).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function fresh(page: Page, start: RegExp) {
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: start }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
}
/** Задание с обязательным параметром: в наборе такого нет */
async function addFix(url: string) {
  const res = await fetch(`${url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: crypto.randomUUID(),
      items: [
        {
          kind: "work.step",
          parentId: null,
          domainId: "orchestrator",
          name: "Исправить настройку",
          properties: {
            code: "agt.fix",
            paramsSchema: {
              type: "object",
              required: ["subject"],
              properties: { subject: { type: "string", title: "Предмет" } },
            },
          },
        },
      ],
    }),
  });
  const body = await res.text();
  expect(res.ok, body).toBe(true);
}
interface Rule {
  id: string;
  name: string;
  start: string;
  steps: { control?: string; kind?: string; params?: object; timeoutSec?: number }[];
}
interface Control {
  control: string;
  starts?: string[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rules = async (url: string) => {
  const list = await read<Rule[] | { items: Rule[] }>(`${url}/rules`);
  return Array.isArray(list) ? list : list.items;
};
const ruleOf = async (url: string, id: string) => (await rules(url)).find((r) => r.id === id);
/** Система, которая запускает задания из других правил */
async function starts(page: Page, list: string[] | undefined) {
  await page.route(/\/reference(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { ruleControls: Control[]; ruleStarts: string[] };
    // Набор agents запуск по расписанию не объявляет: добавляем то, о чём спрашивает тест
    body.ruleStarts = [...new Set([...body.ruleStarts, ...(list ?? [])])];
    for (const c of body.ruleControls)
      if (c.control === "runWork") {
        delete c.starts;
        if (list) c.starts = list;
      }
    await route.fulfill({ response: res, json: body });
  });
}

test("правило по событию: задание — в общем списке действий, параметры и срок уходят на сервер", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await addFix(stand.url);
  // Задание завели мимо консоли: открытое правило читает их список, когда открывают страницу
  await page.reload();
  const groups = add(page).locator("optgroup");
  await expect(groups.and(page.locator("[label=Задания]"))).toHaveCount(1);
  await expect(groups.and(page.locator("[label=Агент]"))).toHaveCount(1);
  await add(page).selectOption({ label: "Задание «Исправить настройку»" });
  // Обязательного параметра нет — включённое правило не применить
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Предмет");
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  await step(page, 2)
    .getByLabel(/^Предмет/)
    .fill("камера 1");
  await step(page, 2).getByLabel("Срок задания, мин").fill("30");
  // План называет, с чем задание запустят
  await plan(page).click();
  await expect(dialog).toContainText("Предмет: камера 1, срок 30 мин");
  await page.keyboard.press("Escape");
  await apply(page);
  expect((await ruleOf(stand.url, EVENT_RULE))?.steps[1]).toEqual({
    control: "runWork",
    kind: expect.any(String) as unknown,
    params: { subject: "камера 1" },
    timeoutSec: 1800,
  });
  // Правку параметра план называет словами
  await step(page, 2)
    .getByLabel(/^Предмет/)
    .fill("камера 2");
  await plan(page).click();
  await expect(dialog).toContainText("камера 2");
});

test("новое правило с ручным запуском: имя — по заданию, запуск считает его действием", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await fresh(page, /Вручную/);
  await add(page).selectOption({ label: "Задание «Разобрать затык»" });
  const name = "Вручную → Задание «Разобрать затык»";
  await expect(page.getByRole("textbox", { name: "Название" })).toHaveValue(name);
  await apply(page);
  await expect
    .poll(async () => (await rules(stand.url)).find((r) => r.name === name))
    .toMatchObject({ start: "manual", steps: [{ control: "runWork", kind: "work-step-triage" }] });
  await page.getByRole("button", { name: "Запустить сейчас" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Запустить" }).click();
  await expect(page.getByText("Правило выполнено: 1 из 1")).toBeVisible();
  // Исхода у такого задания нет: правило его не ждёт
  await page.getByRole("tab", { name: /^Запуски/ }).click();
  const row = page.getByRole("row", { name: /Вручную/ });
  if (!(await page.getByText("запущено, правило не ждёт конца").isVisible())) await row.click();
  await expect(page.getByText("запущено, правило не ждёт конца")).toBeVisible();
  await expect(page.getByText(/ветка «если/)).toHaveCount(0);
  // Работу правила открывают из его запуска: там её состояние и отмена
  await expect(page.getByRole("button", { name: "открыть работу" })).toBeVisible();
  await page.getByRole("button", { name: "Работа «Разобрать затык»" }).click();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Разобрать затык");
  await expect(page.getByRole("main")).toContainText("Вид: Работа");
  await expect(page.getByRole("main").getByRole("button", { name: "Отменить", exact: true })).toBeVisible();
});

test("другое задание на том же месте: срок остаётся", async ({ page, openApp }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await add(page).selectOption({ label: "Задание «Написать код»" });
  await step(page, 2).getByRole("button", { name: "Параметры" }).click();
  await step(page, 2).getByLabel("Срок задания, мин").fill("30");
  const kind = step(page, 2).getByRole("combobox").first();
  await kind.selectOption({ label: "Задание «Проверить правку»" });
  const wait = step(page, 2).getByLabel("Срок задания, мин");
  if (!(await wait.isVisible()))
    await step(page, 2)
      .getByRole("button", { name: /Параметры|мин/ })
      .first()
      .click();
  await expect(wait).toHaveValue("30");
});

test("задания ещё нет: его создают, не теряя черновика правила", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  const title = page.getByRole("textbox", { name: "Название" });
  await title.fill("Черновик правила");
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: "Задание", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Новое задание" });
  const create = dialog.getByRole("button", { name: "Создать", exact: true });
  await expect(create).toBeDisabled();
  await dialog.getByLabel(/^Имя/).fill("Собрать материалы");
  await dialog.getByLabel(/^Код/).fill("agt.collect");
  await create.click();
  await expect(dialog).toHaveCount(0);
  await expect(title).toHaveValue("Черновик правила");
  await add(page).selectOption({ label: "Задание «Собрать материалы»" });
  await apply(page);
  expect((await ruleOf(stand.url, EVENT_RULE))?.steps).toHaveLength(2);
});

test("расписание: задание есть, когда система его объявила для такого запуска", async ({ page, openApp }) => {
  await starts(page, ["schedule"]);
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await expect(add(page)).toBeVisible();
  await expect(add(page).locator("option", { hasText: "Задание «" })).toHaveCount(0);
  await fresh(page, /По расписанию/);
  await expect(add(page).locator("option", { hasText: "Задание «Написать код»" })).toHaveCount(1);
});

test("система запускает задания только из сценариев: в правиле их нет, слева есть", async ({ page, openApp }) => {
  await starts(page, undefined);
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await expect(add(page)).toBeVisible();
  await expect(add(page).locator("option", { hasText: "Задание «" })).toHaveCount(0);
  await expect(page.getByRole("treeitem", { name: /^Задания/ })).toBeVisible();
});

test("система без заданий: в правиле их нет", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await fresh(page, /По событию/);
  await expect(add(page)).toBeVisible();
  await expect(add(page).locator("option", { hasText: "Задание «" })).toHaveCount(0);
  await expect(add(page).locator("optgroup[label=Задания]")).toHaveCount(0);
});

/** Список открыт окном с поиском: сколько бы пунктов в нём ни было */
async function finder(page: Page, label: string) {
  await page.getByLabel(label, { exact: true }).last().click();
  await expect(page.getByPlaceholder("Поиск в списке…")).toBeFocused();
  return page.locator(".cbx");
}

test("события, условия и действия выбирают из одинакового списка: поиск и категории слева", async ({
  page,
  openApp,
}) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  for (const [label, cats, option] of [
    ["Добавить событие", ["Все4", "Конвейер2", "Агент2"], "Агент: сбой"],
    ["Добавить условие", ["Все2", "Время1", "Устройства1"], "Устройство на связи"],
    ["Добавить действие", ["Все", "Задания"], "Новое задание…"],
  ] as const) {
    const list = await finder(page, label);
    for (const cat of cats) await expect(list.locator(".cbx-cat", { hasText: cat })).toBeVisible();
    await expect(list.getByRole("option", { name: option, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
  }
});

test("«Агент: сбой» и «Конвейер: сбой» — разные события, хотя код один", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  // Правило набора ждёт сбоя агента: раньше поле называло его «Конвейер: сбой»
  const kind = page.getByLabel("Вид события 1", { exact: true });
  await expect(kind.locator("option:checked")).toHaveText("Агент: сбой");
  const list = await finder(page, "Добавить событие");
  await list.getByRole("option", { name: "Конвейер: сбой", exact: true }).click();
  await expect(page.getByLabel("Вид события 2", { exact: true }).locator("option:checked")).toHaveText(
    "Конвейер: сбой",
  );
  await apply(page);
  const rule = (await ruleOf(stand.url, EVENT_RULE)) as Rule & { triggers: { event: string; kinds: string[] }[] };
  expect(rule.triggers.map((x) => [x.event, x.kinds])).toEqual([
    ["failed", ["agent.agent"]],
    ["failed", ["agent.pipeline"]],
  ]);
});

test("условие выбирают сразу, а не ставят «Время» наугад", async ({ page, openApp }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  const list = await finder(page, "Добавить условие");
  await list.getByRole("option", { name: "Устройство на связи", exact: true }).click();
  await expect(page.getByLabel("Вид условия 1", { exact: true })).toHaveValue("online");
});

test("«Новое задание…» в списке действий: задание создают, и оно сразу стоит в правиле", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  const list = await finder(page, "Добавить действие");
  await list.getByRole("option", { name: "Новое задание…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Новое задание" });
  await dialog.getByLabel(/^Имя/).fill("Собрать материалы");
  await dialog.getByLabel(/^Код/).fill("agt.collect");
  await dialog.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Вид пункта 2", { exact: true }).locator("option:checked")).toHaveText(
    "Задание «Собрать материалы»",
  );
  await expect(page.getByLabel("Вид пункта 2", { exact: true })).toBeFocused();
  await apply(page);
  expect((await ruleOf(stand.url, EVENT_RULE))?.steps[1]?.control).toBe("runWork");
});

test("окно нового задания закрыли, пока шёл запрос: черновик правила остаётся как есть", async ({ page, openApp }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route(/\/units(\?|$)/, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  const list = await finder(page, "Добавить действие");
  await list.getByRole("option", { name: "Новое задание…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Новое задание" });
  await dialog.getByLabel(/^Имя/).fill("Собрать материалы");
  await dialog.getByLabel(/^Код/).fill("agt.collect");
  const sent = page.waitForRequest((r) => r.method() === "POST" && /\/units(\?|$)/.test(r.url()));
  await dialog.getByRole("button", { name: "Создать", exact: true }).click();
  await sent;
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await page.getByLabel("Название").fill("Правка после отмены");
  answer();
  await expect(page.locator("option", { hasText: "Собрать материалы" }).first()).toBeAttached();
  await expect(page.getByLabel("Название")).toHaveValue("Правка после отмены");
  await expect(page.getByLabel("Вид пункта 2", { exact: true })).toHaveCount(0);
});

test("правило о двух видах: в поле — оба имени", async ({ page, openApp }) => {
  await page.route(/\/rules(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items: { id: string; triggers: { kinds: string[] }[] }[] };
    const trigger = body.items.find((r) => r.id === EVENT_RULE)?.triggers[0];
    if (trigger) trigger.kinds = ["agent.pipeline", "agent.agent"];
    await route.fulfill({ response: res, json: body });
  });
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await expect(page.getByLabel("Вид события 1", { exact: true }).locator("option:checked")).toHaveText(
    "Конвейер: сбой, Агент: сбой",
  );
});

test("система не запускает задания из правил: «Новое задание…» в списке действий нет", async ({ page, openApp }) => {
  await starts(page, undefined);
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  const list = await finder(page, "Добавить действие");
  await expect(list.getByRole("option", { name: /адание/ })).toHaveCount(0);
});

test("одни и те же задания — в правиле и в сценарии", async ({ page, openApp }) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  const tasks = (label: string) =>
    page.getByLabel(label, { exact: true }).last().locator("optgroup[label=Задания] option");
  // Набор: три задания и «Новое задание…»
  await expect(tasks("Добавить действие")).toHaveCount(4);
  // По одному: весь список по подписи роняет страницу в Firefox (e2e/BROWSERS.md)
  const inRule: string[] = [];
  for (let i = 0; i < 4; i++) inRule.push((await tasks("Добавить действие").nth(i).textContent()) ?? "");
  await page.getByRole("treeitem", { name: /Код по спецификации/ }).click();
  await expect(tasks("Добавить задание")).toHaveText(inRule.map((x) => x.replace(/^Задание «(.*)»$/, "$1")));
});

test("задание стоит в обычном правиле: страница задания называет правило, удалить нельзя", async ({
  page,
  openApp,
}) => {
  await openApp(`#rule=${EVENT_RULE}`, "agents");
  await add(page).selectOption({ label: "Задание «Разобрать затык»" });
  await apply(page);
  await page.getByRole("treeitem", { name: /^Задания/ }).click();
  await page
    .getByRole("row", { name: /Разобрать затык/ })
    .getByRole("button", { name: "Разобрать затык" })
    .click();
  await expect(page.getByRole("region", { name: "Используется в сценариях и правилах" })).toContainText(
    "Агент упал — перезапустить",
  );
});
