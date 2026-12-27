import type { Page } from "@playwright/test";
import { applyOptions } from "../options-plan.ts";
import { expect, skipCountdown, test } from "../stand.ts";

// Пункты api/ACCEPTANCE.md, которых не проверяют сценарии разделов (таблица — COVERAGE.md)
test.use({ ui: "new" });
const CONTROLLER = "30000294-0000-4000-8000-000000000000";
const UNKNOWN = "30000299-0000-4000-8000-000000000000";

interface Unit {
  uid: string;
  kind: string;
  name: string;
  version: string;
  serverId?: string;
  properties: Record<string, unknown>;
  status?: { observed?: Record<string, unknown> };
}
const read = async <T = Unit>(url: string) => (await (await fetch(url)).json()) as T;
const list = async (url: string, query: string) => (await read<{ items: Unit[] }>(`${url}/units?${query}`)).items;

test("незнакомый вид: карточка по схеме, ошибка у поля, план с подписью", async ({ page, openApp, stand }) => {
  await openApp(`#node=${UNKNOWN}`);
  const main = page.getByRole("main");
  await expect(page.getByRole("treeitem", { name: /Незнакомый объект 1/ })).toBeVisible();
  await expect(main.getByRole("button", { name: "Дополнительно" })).toBeVisible();
  await expect(main.getByLabel("Серийный номер")).toBeDisabled();
  await expect(main.getByRole("switch", { name: "Работает" })).toBeChecked();
  await main.getByRole("spinbutton", { name: "Порт" }).fill("99999");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const plan = page.getByRole("dialog");
  await plan
    .getByRole("alert")
    .getByRole("button", { name: /^Порт: .*65535/ })
    .click();
  await expect(plan).toHaveCount(0);
  await expect(main.getByText(/65535/)).toBeVisible();
  await expect(main.getByRole("spinbutton", { name: "Порт" })).toBeFocused();
  await main.getByRole("spinbutton", { name: "Порт" }).fill("8080");
  await main.getByLabel("Заголовок").fill("Пульт 2");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(plan.getByRole("cell", { name: "Заголовок", exact: true })).toBeVisible();
  await plan.getByRole("button", { name: "Применить (1)" }).click();
  await expect.poll(async () => (await read(`${stand.url}/units/${UNKNOWN}`)).properties["title"]).toBe("Пульт 2");
});

test("незнакомый вид: команда сразу, новый датчик, удаление с числом", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${CONTROLLER}`);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Поставить на охрану" }).click();
  const armed = async () => (await read(`${stand.url}/units/${CONTROLLER}`)).status?.observed?.["armed"];
  await expect.poll(armed).toBe(true);

  await main.getByRole("button", { name: "Добавить", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя").fill("Датчик сценария");
  await dialog.getByRole("button", { name: /^(Добавить|Создать)/ }).click();
  const sensors = async () =>
    (await list(stand.url, `parentId=${CONTROLLER}`)).filter((u) => u.name === "Датчик сценария");
  await expect.poll(async () => (await sensors()).length).toBe(1);
  await page.getByRole("treeitem", { name: /Датчик сценария/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Удалить" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await skipCountdown(page);
  await expect.poll(async () => (await sensors()).length).toBe(0);
});

test("описание вида сменилось: карточка с новым полем, правка на месте", async ({ page, openApp, stand }) => {
  await openApp(`#node=${UNKNOWN}`);
  await page.getByLabel("Заголовок").fill("Мой черновик");
  const kind = await read<{ schema: { properties: Record<string, unknown> } }>(`${stand.url}/kinds/test.unknown`);
  kind.schema.properties["fresh"] = {
    ...(kind.schema.properties["title"] as object),
    "x-label": { key: "field.test.fresh", text: "Свежее поле" },
  };
  const answer = await fetch(`${stand.url}/test/kinds/test.unknown`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(kind),
  });
  expect(answer.ok).toBe(true);
  await expect(page.getByLabel("Свежее поле")).toBeVisible();
  await expect(page.getByLabel("Заголовок")).toHaveValue("Мой черновик");
});

test("П-05: пустое имя не принимается", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("treeitem").filter({ hasText: "Ночной обход" }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переименовать" }).click();
  const field = page.getByRole("tree").getByRole("textbox");
  await field.fill("");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Укажите имя")).toBeVisible();
  await expect(field).toBeVisible();
});

test("П-06: сервер без связи — отчёт называет причину, на сервере прежнее", async ({ page, openApp, stand }) => {
  await openApp();
  const server = (await list(stand.url, "kind=server&limit=100")).find((u) => u.name === "Сервер — Филиал");
  const camera = (await list(stand.url, `kind=camera&serverId=${server?.uid ?? ""}`))[0];
  if (!camera) throw new Error("у сервера «Филиал» нет камер");
  await openApp(`?again#node=${camera.uid}&tab=gen`);
  await page
    .getByRole("main")
    .getByLabel(/^Имя\s*(изменено)?$/)
    .fill("Не применится");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText(/не отвечает|без связи/).first()).toBeVisible({ timeout: 15_000 });
  expect((await read(`${stand.url}/units/${camera.uid}`)).name).toBe(camera.name);
});

test("Г-02: объект занят чужой операцией — отказ словами, правка на месте", async ({ page, openApp, stand }) => {
  await openApp(`#node=${UNKNOWN}`);
  await page.getByLabel("Заголовок").fill("Занято");
  await page.route(/\/operations(\?|$)/, (route) =>
    route.fulfill({
      status: 409,
      contentType: "application/problem+json",
      body: JSON.stringify({ code: "BUSY", status: 409, title: "busy" }),
    }),
  );
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("консоль выполняет групповую операцию").first()).toBeVisible();
  expect((await read(`${stand.url}/units/${UNKNOWN}`)).properties["title"]).not.toBe("Занято");
  await expect(page.getByLabel("Заголовок")).toHaveValue("Занято");
});

test("сервер не принял операцию: отчёт с «Повторить», правка на месте", async ({ page, openApp }) => {
  await openApp("#node=30000013-0000-4000-8000-000000000000&tab=gen");
  await page.route(/\/operations(\?|$)/, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/problem+json",
      body: '{"code":"INTERNAL","message":"сбой"}',
    }),
  );
  await page
    .getByRole("main")
    .getByLabel(/^Имя\s*(изменено)?$/)
    .fill("Новое имя");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  const report = page.getByRole("dialog", { name: /^Отчёт/ });
  await expect(report.getByRole("button", { name: "Повторить неудачные (1)" })).toBeVisible();
  await report.locator(".cfoot").getByRole("button", { name: "Закрыть" }).click();
  await expect(page.getByRole("main").getByLabel(/^Имя\s*(изменено)?$/)).toHaveValue("Новое имя");
  await page.unroute(/\/operations(\?|$)/);
  await page.getByRole("main").getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByRole("dialog", { name: /^Отчёт · «Главный вход» · повтор: применено 1/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("О-06: чего система не умеет, того нет на экране", async ({ page, openApp }) => {
  await openApp("", "one-domain");
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Ассистент" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("treeitem").filter({ hasText: "Вход на видеостене по движению" }).click();
  await expect(page.getByText(/нет в этой системе/).first()).toBeVisible();
});

test("система без VMS: свои срезы, разделы и область", async ({ page, openApp }) => {
  await openApp("", "agents");
  await expect(page.getByRole("tablist", { name: "Разделы" }).getByRole("tab")).toHaveText([
    "Агенты",
    "Автоматизация",
    "Права",
    "Журнал",
    "Очередь задач",
  ]);
  for (const name of ["Камеры", "Серверы", "Хранилища", "Детекторы"])
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "По моделям" }).click();
  const model = page.getByRole("treeitem").filter({ hasText: "Локальная модель" });
  await model.click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("treeitem").filter({ hasText: "Агент поддержки" })).toBeVisible();
  await openApp("?again#node=agent-Support_1", "agents");
  await expect(page.getByRole("main")).toContainText("Агент поддержки");
});

test.describe("правила", () => {
  test.beforeEach(async ({ page, openApp }) => {
    await openApp();
    await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  });

  test("А-06: порядок правил на одно событие, отмена", async ({ page }) => {
    await page.getByRole("treeitem", { name: "Вход на видеостене по движению" }).click();
    const order = page.locator(".rl-ordl li");
    const before = await order.allInnerTexts();
    await page.getByRole("button", { name: "Выполнять раньше" }).first().click();
    const at = before.findIndex((s) => s.includes("Вход на видеостене"));
    await expect(order.nth(at - 1)).toContainText("Вход на видеостене");
    await page.getByRole("button", { name: "Отменить", exact: true }).click();
    await expect(order.nth(at)).toContainText("Вход на видеостене");
  });

  test("А-10: повторить невыполненное — новый запуск только с отказавшими шагами", async ({ page, stand }) => {
    const RULE = "70000002-0000-4000-8000-000000000000";
    const fires = async () =>
      (await read<{ items: { id: string; steps: unknown[] }[] }>(`${stand.url}/rules/${RULE}/fires`)).items;
    const before = (await fires()).length;
    await page.getByRole("treeitem", { name: "Сирена по двери" }).click();
    await page.getByRole("tab", { name: "Запуски" }).click();
    const retry = page.getByRole("button", { name: /^Повторить невыполненное/ });
    await page.getByRole("button", { name: /^С отказами/ }).click();
    await page.locator(".rl-fb").first().click();
    await retry.first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Повторить", exact: true }).click();
    await expect.poll(async () => (await fires()).length).toBe(before + 1);
    expect((await fires())[0]?.steps).toHaveLength(1);
  });

  test("А-11: вернуть прежнюю версию правила", async ({ page }) => {
    await page.getByRole("treeitem", { name: "Охрана входа ночью" }).click();
    await page.getByRole("tab", { name: /История/ }).click();
    await page.getByRole("button", { name: "Вернуть эту версию" }).last().click();
    // План открывается сам
    const plan = page.getByRole("dialog");
    await plan.getByRole("button", { name: /^Применить/ }).click();
    await expect(page.getByText(/^Правило применено/)).toBeVisible();
    await page.getByRole("tab", { name: /История/ }).click();
    await expect(page.getByText(/^Возврат к версии 1/)).toBeVisible();
  });
});

test("Х-04: чужая правка другого поля тома не мешает своей", async ({ page, openApp, stand }) => {
  const VOLUME = `${stand.url}/units/60000001-0000-4000-8000-000000000000`;
  await openApp("#node=60000001-0000-4000-8000-000000000000");
  await page.getByRole("switch", { name: "Только чтение" }).click();
  const res = await fetch(VOLUME, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${(await read(VOLUME)).version}"` },
    body: JSON.stringify({ properties: { dir: "D:\\Другая" } }),
  });
  expect(res.status, await res.text()).toBe(200);
  await expect(page.locator('input[value="D:\\\\Другая"]')).toBeVisible();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect
    .poll(async () => (await read(VOLUME)).properties)
    .toMatchObject({ dir: "D:\\Другая", writeStopped: true });
});

const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
async function applyPlan(page: Page, n: number) {
  await page.getByRole("button", { name: `Показать план (${n})` }).click();
  const plan = page.getByRole("dialog");
  await plan.getByRole("button", { name: `Применить (${n})` }).click();
  await expect(plan).toHaveCount(0);
}

test("Х-02, Х-08: ещё один том и его удаление", async ({ page, openApp, stand }) => {
  const ARCHIVE = id(50000001);
  const count = async () => (await list(stand.url, `parentId=${ARCHIVE}&limit=1000`)).length;
  await page.clock.install();
  await openApp(`#node=${ARCHIVE}&tab=arch`);
  const before = await count();
  const ids = new Set((await list(stand.url, `parentId=${ARCHIVE}&limit=1000`)).map((u) => u.uid));
  await page.getByRole("button", { name: "Том", exact: true }).click();
  // Хранилище с шифрованием: том ждёт ключ
  await page.getByRole("dialog").getByRole("button", { name: "Сгенерировать" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Добавить в план" }).click();
  await applyPlan(page, 1);
  await expect.poll(count).toBe(before + 1);
  const made = (await list(stand.url, `parentId=${ARCHIVE}&limit=1000`)).find((u) => !ids.has(u.uid));
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${made?.uid ?? ""}`);
  await page.getByRole("button", { name: "Удалить том" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("button", { name: "Удалить", exact: true })).toBeDisabled();
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  expect(await count()).toBe(before + 1);
  await page.clock.runFor(11_000);
  await expect.poll(count).toBe(before);
});

test("Х-07: форматировать том", async ({ page, openApp, stand }) => {
  const VOLUME = `${stand.url}/units/${id(60000017)}`;
  await openApp(`#node=${id(60000017)}`);
  await page.getByRole("button", { name: "Форматировать…" }).click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page.getByRole("dialog").getByRole("button", { name: "Форматировать", exact: true }).click();
  const main = page.getByRole("main");
  await expect(main.getByText("Форматируется").first()).toBeVisible();
  await expect(page.getByText("Том отформатирован")).toBeVisible({ timeout: 20_000 });
  await expect(main.getByText("Готов (0%)").first()).toBeVisible();
  expect((await read(VOLUME)).properties["state"]).toBe("ready");
});

test("А-14: удалённая камера в правиле", async ({ page, openApp, stand }) => {
  const rule = async () =>
    (
      await read<{ items: { name: string; version: string; steps: { target?: { gone?: string[] } }[] }[] }>(
        `${stand.url}/rules`,
      )
    ).items.find((r) => r.name === "Охрана входа ночью");
  await page.clock.install();
  await openApp(`#node=${id(30000041)}`);
  const before = await rule();
  await page.getByRole("main").getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Удалить/ }).click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("правил автоматизации перестанут работать:");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  await page.clock.runFor(16_000);
  await expect.poll(async () => JSON.stringify(await rule())).toContain('"gone":["Запасной вход"]');
  expect((await rule())?.version).not.toBe(before?.version);
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("treeitem", { name: "Охрана входа ночью" }).click();
  await expect(page.getByRole("main")).toContainText("Правило ссылается на удалённое устройство «Запасной вход»");
});

test.describe("форма правила", () => {
  const RULE = "Сирена по двери";
  interface Rule {
    name: string;
    validForSec?: number;
    status?: unknown;
    enabled: boolean;
    triggers: { match?: Record<string, unknown> }[];
    steps: { source?: string; action?: string; params?: Record<string, unknown> }[];
  }
  const rules = async (url: string) => (await read<{ items: Rule[] }>(`${url}/rules`)).items;
  const ruleOf = async (url: string) => (await rules(url)).find((r) => r.name === RULE);
  const showPlan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
  const applyRule = async (page: Page) => {
    await showPlan(page).click();
    const plan = page.getByRole("dialog");
    await plan.getByRole("button", { name: /^Применить/ }).click();
    await expect(page.getByText(/^Правило применено/)).toBeVisible();
  };
  test.beforeEach(async ({ page, openApp }) => {
    await openApp();
    await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
    await page.getByRole("treeitem", { name: RULE }).click();
  });

  test("А-18: «Выполнить не позже» и состояние", async ({ page, stand }) => {
    const main = page.getByRole("main");
    await expect(main.locator(".sub", { hasText: /^Сервер: / })).toBeVisible();
    const valid = page.getByRole("spinbutton", { name: "Выполнить не позже" });
    await expect(main.getByText("с после события")).toBeVisible();
    await expect(main.getByText("Если это время прошло, сервер не выполнит действие.")).toBeVisible();
    await valid.fill("5");
    await valid.blur();
    await expect(main.getByText("«Выполнить не позже»: укажите время от 10 до 600 секунд.").first()).toBeVisible();
    await valid.fill("120");
    await valid.blur();
    await applyRule(page);
    const now = await ruleOf(stand.url);
    expect(now?.validForSec).toBe(120);
    expect(now?.status).toBeDefined();
    for (const r of (await rules(stand.url)).filter((x) => !x.enabled)) expect(r.status ?? null).toBeNull();
  });

  test("А-19: поля события", async ({ page, stand }) => {
    await page.locator("summary", { hasText: "Поля события" }).first().click();
    const json = page.getByRole("textbox", { name: "Поля события" }).first();
    await json.fill('{"pass": 3}');
    await json.blur();
    await applyRule(page);
    expect((await ruleOf(stand.url))?.triggers[0]?.match?.["pass"]).toBe(3);
  });

  test("А-20: действие детектора", async ({ page, stand }) => {
    await page
      .getByRole("region", { name: "То" })
      .getByRole("combobox", { name: "Добавить действие", exact: true })
      .last()
      .selectOption({ label: "Проверить архив" });
    const step = page.getByRole("group", { name: /^Действие \d+$/ }).last();
    await step.getByLabel("Вид детектора").selectOption({ index: 1 });
    await expect(step.getByLabel(/^Архив/)).toBeVisible();
    await step.getByRole("button", { name: /^Выбрать/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill("Главный вход");
    await dialog
      .getByRole("checkbox", { name: /^Главный вход/ })
      .first()
      .click();
    await dialog.getByRole("button", { name: "Готово" }).click();
    const before = step.getByLabel(/Секунд до события/);
    const after = step.getByLabel(/Секунд после события/);
    await before.fill("0");
    await after.fill("0");
    await after.blur();
    await expect(
      page
        .getByRole("main")
        .getByText(/задать окно: секунды до или после/)
        .first(),
    ).toBeVisible();
    await before.fill("20");
    await after.fill("40");
    await after.blur();
    await applyRule(page);
    expect((await ruleOf(stand.url))?.steps.at(-1)).toMatchObject({
      action: "scan",
      params: { beforeSec: 20, afterSec: 40 },
    });
  });
});

test("А-22: тревожные события домена", async ({ page, openApp, stand }) => {
  await openApp("#opt=alarm");
  const events = page.getByRole("group", { name: "События, которые поднимают тревогу" });
  await events.getByRole("button", { name: "Движение", exact: true }).click();
  await applyOptions(page);
  const saved = async () => (await list(stand.url, "kind=domain")).map((d) => d.properties["alarm"]);
  await expect.poll(async () => JSON.stringify(await saved())).toContain('"domainEvents":["motion"]');
});

test("А-25: сервер записи и копии", async ({ page, openApp, stand }) => {
  const CAMERA = id(30000041);
  // Камера без своего сервера: его поле не меняют
  await page.route(`**/units/${CAMERA}`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const answer = await route.fetch();
    const unit = (await answer.json()) as { writable?: string[] };
    unit.writable = (unit.writable ?? ["name"]).filter((f) => f !== "serverId");
    return route.fulfill({ response: answer, json: unit });
  });
  await openApp(`#node=${CAMERA}&tab=rec`);
  const card = page.getByRole("region", { name: "Сервер записи" });
  const main = card.getByLabel("Приёмник");
  await main.selectOption({ label: "Сервер — Офис · кластер Центр" });
  await expect(card).toContainText("Назначение держит кластер «Центр»");
  await expect(card).toContainText("серверы занятых кластеров: «Центр»");
  await expect(card.getByRole("button", { name: /кластер Центр/ })).toHaveCount(0);
  const find = card.getByPlaceholder("Найти сервер для копии");
  for (const name of ["Ангар", "Парковка"]) {
    await find.fill(name);
    await card.getByRole("button", { name: new RegExp(name) }).click();
    await expect(find).toHaveValue("");
  }
  await expect(card).toContainText("которые уже хранят копии: «Склады»");
  await expect(card.locator(".rec-copy-name")).toHaveText([/Ангар/, /Парковка/]);
  await card.getByRole("button", { name: "Выше" }).nth(1).click();
  await expect(card.locator(".rec-copy-name")).toHaveText([/Парковка/, /Ангар/]);
  await applyPlan(page, 1);
  const target = async () =>
    (await read(`${stand.url}/units/${CAMERA}`)).status?.observed?.["recordingTarget"] as { copies: string[] } | null;
  await expect.poll(async () => (await target())?.copies.length).toBe(2);
  await card.getByRole("button", { name: "Убрать копию" }).first().click();
  await expect(card.locator(".rec-copy-name")).toHaveText([/Ангар/]);
});

test("Р-05: удалить роль", async ({ page, openApp, stand }) => {
  const NAME = "Диспетчер (старая)";
  const roles = async () => (await read<{ roles: { name: string }[] }>(`${stand.url}/access`)).roles.map((r) => r.name);
  await page.clock.install();
  await openApp();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem", { name: NAME }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Удалить роль/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await skipCountdown(page);
  await expect(page.getByText("Черновик: 1 изменение")).toBeVisible();
  expect(await roles()).toContain(NAME);
  await page.getByRole("button", { name: "Применить…" }).click();
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  await expect.poll(roles).not.toContain(NAME);
});

test("Р-14: режим карты сервера", async ({ page, openApp, stand }) => {
  const SERVER = id(20000001);
  const edge = async () =>
    (await list(stand.url, `implements=vms.archive/1&parentId=${SERVER}&limit=1000`)).find(
      (u) => u.kind === "archive.edge",
    );
  const create = async (auto: boolean) => {
    await openApp(`?${auto}#node=${SERVER}&tab=disk`);
    await page.getByRole("button", { name: "Создать хранилище…" }).click();
    const wizard = page.getByRole("dialog");
    const next = wizard.getByRole("button", { name: "Далее" });
    await wizard.getByRole("radio", { name: /^Карта сервера/ }).click();
    await next.click();
    const mode = wizard.getByLabel("Когда писать");
    await expect(mode.locator("option:checked")).toHaveText("Только при сбое");
    if (auto) await mode.selectOption({ label: "Авто" });
    await next.click();
    if (await next.isVisible()) await next.click();
    await wizard.getByRole("button", { name: "Создать хранилище" }).click();
    await expect.poll(edge).toBeDefined();
    return edge();
  };
  expect((await create(false))?.properties["recordMode"]).toBe("backup");
  const made = await create(true);
  expect(made?.properties).not.toHaveProperty("recordMode");
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${made?.uid ?? ""}&tab=arch`);
  const mode = page.getByRole("main").getByLabel("Когда писать");
  await expect(mode.locator("option:checked")).toHaveText("Авто");
  await expect(page.getByText("При сбое. Если основной записи нет — всегда")).toBeVisible();
  await mode.selectOption({ label: "Постоянно" });
  await applyPlan(page, 1);
  await expect.poll(async () => (await edge())?.properties["recordMode"]).toBe("always");
  // Сервер ответил раньше, чем страница прочитала новое значение
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  await mode.selectOption({ label: "Авто" });
  await applyPlan(page, 1);
  await expect.poll(async () => (await edge())?.properties).not.toHaveProperty("recordMode");
});

test("новое расписание записи — в окне, прямо с камеры и из таблицы сервера", async ({ page, openApp, stand }) => {
  const names = async () =>
    (await read<{ items: { name: string }[] }>(`${stand.url}/schedules`)).items.map((s) => s.name);
  await openApp(`#node=${id(20000001)}&tab=disk`);
  await page.getByRole("button", { name: /^Не пишут/ }).click();
  const row = page.locator(".srv-cam").first();
  await row.getByRole("combobox", { name: /^Хранилище: / }).selectOption({ label: "Хранилище — Офис" });
  await row.getByRole("combobox", { name: /^Режим записи/ }).selectOption({ label: "По расписанию" });
  await page.getByLabel("Расписание записи").first().selectOption({ label: "Новое расписание…" });
  const window = page.getByRole("dialog");
  await expect(window).toContainText("Новое расписание «Запись — ");
  await window.getByLabel("Название").fill("Запись по будням");
  await window.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(window).toHaveCount(0);
  await expect.poll(names).toContain("Запись по будням");
  await expect(page.getByLabel("Расписание записи").first().locator("option:checked")).toHaveText("Запись по будням");
});
