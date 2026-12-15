import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Ручной запуск сценария, отмена и вкладка «Запуски» (из прототипа 159). В старой консоли их нет
test.use({ ui: "new" });
const RULE = "70000002-0000-4000-8000-000000000000";

interface Work {
  uid: string;
  kind: string;
  parentId: string | null;
  name: string;
  domainId: string;
  properties: { kind: string; params?: Record<string, unknown> };
  status: { observed: { state: string; outcome: string | null } };
}
async function read<T>(url: string): Promise<T> {
  return (await (await fetch(url)).json()) as T;
}
const works = async (url: string) => (await read<{ items: Work[] }>(`${url}/units?kind=work.run`)).items;
const workOf = async (url: string, name: string) => (await works(url)).find((w) => w.name === name && !w.parentId);
async function send(url: string, body: object, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  expect(res.ok, url).toBe(true);
}
/** Запустить мимо консоли: так сценарий запускает сама система */
const launch = (url: string, subject: string, kind = "work-task-codegen") =>
  send(`${url}/units`, {
    items: [
      {
        kind: "work.run",
        domainId: "orchestrator",
        name: subject,
        properties: { kind, params: kind.endsWith("codegen") ? { subject } : {} },
      },
    ],
  });
/** Исполнитель сообщил исход задания, которое сейчас идёт */
async function finish(url: string, subject: string, ...outcomes: string[]) {
  const root = await workOf(url, subject);
  for (const outcome of outcomes) {
    const task = (await works(url)).find((w) => w.parentId === root?.uid && w.status.observed.state === "running");
    await send(`${url}/test/events`, { type: "work.outcome", deviceId: task?.uid, outcome });
  }
}
const turnOff = async (url: string) => {
  const { version } = await read<{ version: string }>(`${url}/rules/${RULE}`);
  await send(`${url}/rules/update`, {
    items: [{ ruleId: RULE, version, set: { enabled: false } }],
    idempotencyKey: "scenario-runs-off",
  });
};
const run = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(name) }).and(page.locator("[aria-pressed]"));
const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const start = (page: Page) => page.getByRole("button", { name: "Запустить…", exact: true });
const shot = async (page: Page, n: string) => {
  if (process.env["SHOT"]) await page.screenshot({ path: `${process.env["SHOT"]}${n}.png` });
};

test("запуск: поля сценария, обязательное не пропустить, работа с верными параметрами", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${RULE}`, "agents");
  await start(page).click();
  const dialog = page.getByRole("dialog");
  const go = dialog.getByRole("button", { name: "Запустить", exact: true });
  await expect(go).toBeDisabled();
  await expect(dialog).toContainText("Чтобы запустить, заполнить «Предмет»");
  // Пробелы — не значение
  await dialog.getByLabel("Предмет").fill("   ");
  await expect(go).toBeDisabled();
  await dialog.getByLabel("Предмет").fill(" Фильтр по дате ");
  await dialog.getByRole("switch", { name: "Строгая проверка" }).click();
  await shot(page, "1-dialog");
  await go.click();
  await expect(page.getByText("Сценарий запущен")).toBeVisible();
  await expect(page.getByRole("tab", { name: /Запуски/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: /Запуски/ })).toContainText("идут: 1");
  await expect(run(page, "Фильтр по дате")).toHaveAttribute("aria-pressed", "true");
  const made = await workOf(stand.url, "Фильтр по дате");
  expect(made).toMatchObject({
    domainId: "orchestrator",
    properties: { kind: "work-task-codegen", params: { subject: "Фильтр по дате", strict: true } },
    status: { observed: { state: "running" } },
  });
  const now = card(page, "Фильтр по дате");
  await expect(now).toContainText("Идёт");
  await expect(now).toContainText("Строгая проверка");
  await expect(now.getByRole("listitem").filter({ hasText: "Написать код" })).toContainText("идёт");
  expect((await works(stand.url)).filter((w) => w.name === "Фильтр по дате")).toHaveLength(1);
});

test("ход: раунды и исходы обновляются сами, прошлый раунд свёрнут с причиной", async ({ page, openApp, stand }) => {
  const { url } = stand;
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  await expect(run(page, "Импорт отчётов")).toBeVisible();
  // Запуск завела сама система: консоль его показывает без перезагрузки, а открытый остаётся открытым
  await launch(url, "Экспорт");
  await expect(run(page, "Экспорт")).toContainText("Написать код");
  await expect(card(page, "Импорт отчётов")).toBeVisible();
  await run(page, "Экспорт").click();
  const now = card(page, "Экспорт");
  await finish(url, "Экспорт", "ok", "rejected");
  // Отклонено: сценарий исправляет правку в той же ветке
  await expect(now.getByRole("listitem").filter({ hasText: /^Проверить правку/ })).toContainText("отклонено");
  await expect(run(page, "Экспорт")).toContainText("Раунд 1 из 3 · Написать код");
  await finish(url, "Экспорт", "ok");
  await expect(run(page, "Экспорт")).toContainText("Раунд 2 из 3 · Проверить правку");
  const first = now.getByRole("button", { name: /Раунд 1 из 3/ });
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(first).toContainText("Написать код: успех");
  await expect(now.getByRole("button", { name: /Раунд 2 из 3/ })).toHaveAttribute("aria-expanded", "true");
  await first.click();
  await expect(now).toContainText("отклонено");
  await shot(page, "2-rounds");
  await now.getByRole("radio", { name: "Схема" }).click();
  await expect(now.getByText("Проверить правку").first()).toBeVisible();
  await shot(page, "3-scheme");
  await finish(url, "Экспорт", "ok");
  await expect(now).toContainText("Выполнен");
  await expect(now.getByRole("button", { name: "Отменить запуск…" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /Запуски/ })).not.toContainText("идут");
});

test("отмена: запуск останавливается, задание получает «сбой», законченное отменить нельзя", async ({
  page,
  openApp,
  stand,
}) => {
  const { url } = stand;
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  await expect(run(page, "Импорт отчётов")).toBeVisible();
  await launch(url, "Первый");
  await launch(url, "Второй");
  await run(page, "Первый").click();
  await card(page, "Первый").getByRole("button", { name: "Отменить запуск…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("«Первый»: система остановит текущее задание и закончит запуск");
  await shot(page, "4-cancel");
  await dialog.getByRole("button", { name: "Не отменять" }).click();
  expect((await workOf(url, "Первый"))?.status.observed.state).toBe("running");
  await card(page, "Первый").getByRole("button", { name: "Отменить запуск…" }).click();
  await dialog.getByRole("button", { name: "Отменить запуск", exact: true }).click();
  await expect(page.getByText("Запуск отменён")).toBeVisible();
  await expect(card(page, "Первый")).toContainText("Отменён");
  await expect(card(page, "Первый")).toContainText("работу отменили");
  expect((await workOf(url, "Первый"))?.status.observed.state).toBe("cancelled");
  expect((await workOf(url, "Второй"))?.status.observed.state).toBe("running");

  await run(page, "Второй").click();
  await card(page, "Второй").getByRole("button", { name: "Отменить задание…" }).click();
  await expect(dialog).toContainText("«Написать код»: исход станет «сбой»");
  await dialog.getByRole("button", { name: "Отменить задание", exact: true }).click();
  await expect(page.getByText("Задание отменено")).toBeVisible();
  // У «Написать код» нет ветки «сбой»: сценарий кончается
  await expect(card(page, "Второй")).toContainText("Сбой");
  expect((await workOf(url, "Второй"))?.status.observed).toMatchObject({ state: "done", outcome: "failed" });
  await shot(page, "5-task-cancelled");

  // Пока окно открыто, задание закончилось само
  await launch(url, "Третий");
  await run(page, "Третий").click();
  await card(page, "Третий").getByRole("button", { name: "Отменить задание…" }).click();
  await finish(url, "Третий", "ok");
  // Под окном список для чтения с экрана скрыт
  await expect(page.locator(".wk-run", { hasText: "Третий" })).toContainText("Проверить правку");
  await dialog.getByRole("button", { name: "Отменить задание", exact: true }).click();
  await expect(page.getByText("Задание уже закончилось: отменять нечего")).toBeVisible();
  expect((await workOf(url, "Третий"))?.status.observed.state).toBe("running");
});

test("выключенный сценарий: запустить нельзя, ждущий запуск назван и снимается", async ({ page, openApp, stand }) => {
  const { url } = stand;
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  await turnOff(url);
  await expect(start(page)).toBeDisabled();
  await expect(start(page)).toHaveAttribute("title", "Сценарий выключен. Сначала включить его");
  await launch(url, "Отчёт");
  await run(page, "Отчёт").click();
  await expect(card(page, "Отчёт")).toContainText("Сценарий выключен, поэтому запуск не начался");
  await expect(page.getByRole("button", { name: /^Ждут/ })).toContainText("1");
  await shot(page, "6-wait");
  await card(page, "Отчёт").getByRole("button", { name: "Отменить запуск…" }).click();
  await expect(page.getByRole("dialog")).toContainText("Система снимет его с очереди");
  await page.getByRole("dialog").getByRole("button", { name: "Отменить запуск", exact: true }).click();
  await expect(card(page, "Отчёт")).toContainText("Отменён");
  await expect(card(page, "Отчёт")).toContainText("Система не выполняла заданий этого запуска");
  expect((await workOf(url, "Отчёт"))?.status.observed.state).toBe("cancelled");
});

test("список слева: «Запустить…» в меню строки; у сценария без хода видно, что запуски ждут", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#sec=rules", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("treeitem", { name: /Код по спецификации/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Запустить…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Предмет").fill("Из меню");
  await page.keyboard.press("Enter");
  await expect(run(page, "Из меню")).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("treeitem", { name: /Исследование/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Исследование");
  await expect(start(page)).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /Запуски/ })).toHaveCount(0);
  await launch(stand.url, "Обзор", "work-task-research");
  await page.getByRole("tab", { name: /Запуски/ }).click();
  await expect(card(page, "Обзор")).toContainText("У сценария нет хода, поэтому запуск не начался");
});

test("отказ сервера — словами; команды система не объявила — кнопок нет", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  await expect(run(page, "Импорт отчётов")).toBeVisible();
  await page.route(`${stand.url}/units`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 403, json: { code: "PERMISSION_DENIED", message: "no" } })
      : route.fallback(),
  );
  await start(page).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Предмет").fill("Нельзя");
  await dialog.getByRole("button", { name: "Запустить", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Нет прав на это действие");
  await expect(dialog.getByLabel("Предмет")).toHaveValue("Нельзя");
  expect(await workOf(stand.url, "Нельзя")).toBeUndefined();

  // Система работы показывает, но заводить и отменять их не даёт
  await launch(stand.url, "Идёт");
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items?: Record<string, unknown>[] } | Record<string, unknown>[];
    for (const k of Array.isArray(body) ? body : (body.items ?? []))
      if (k["kind"] === "work.run") Object.assign(k, { capabilities: [], actions: [] });
    await route.fulfill({ response: res, json: body });
  });
  await page.reload();
  await run(page, "Идёт").click();
  await expect(card(page, "Идёт")).toContainText("Написать код");
  await expect(start(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Отменить (запуск|задание)/ })).toHaveCount(0);
});

test("приглушённый сценарий: кнопка недоступна; пропущенный запуск назван, задания в нём не «успех»", async ({
  page,
  openApp,
  stand,
}) => {
  const { url } = stand;
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  const { version } = await read<{ version: string }>(`${url}/rules/${RULE}`);
  await send(`${url}/rules/update`, {
    items: [{ ruleId: RULE, version, set: { mute: { until: "2099-01-01T00:00:00Z", reason: "ремонт" } } }],
    idempotencyKey: "scenario-runs-mute",
  });
  await launch(url, "Тихий");
  await expect(start(page)).toBeDisabled();
  await expect(start(page)).toHaveAttribute("title", /Сценарий сейчас не работает/);
  await run(page, "Тихий").click();
  const now = card(page, "Тихий");
  await expect(now).toContainText("Проверки");
  await expect(now).toContainText("не выполнялось");
  await expect(now).not.toContainText("успех");
  await shot(page, "7-muted");
});

test("хода в последних записях нет: карточка спрашивает его по работе, а нет и там — показывает задания", async ({
  page,
  openApp,
  stand,
}) => {
  const { url } = stand;
  let kept = true;
  await page.route(/\/rules\/[^/]+\/fires(\?|$)/, (route) =>
    kept && route.request().url().includes("workId=") ? route.fallback() : route.fulfill({ json: { items: [] } }),
  );
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  await launch(url, "Давний");
  await run(page, "Давний").click();
  const now = card(page, "Давний");
  await expect(now.getByRole("button", { name: "Отменить задание…" })).toBeVisible();
  await expect(now).not.toContainText("Хода этого запуска в системе нет");
  kept = false;
  await page.reload();
  await run(page, "Давний").click();
  await expect(now).toContainText("Хода этого запуска в системе нет");
  await expect(now.getByRole("listitem")).toHaveCount(1);
  // Следующее задание появляется само
  await finish(url, "Давний", "ok");
  await expect(now.getByRole("listitem")).toHaveCount(2);
  await expect(now.getByRole("listitem").filter({ hasText: "Проверить правку" })).toContainText("идёт");
});

test("запуски не прочитались: причина словами, а не «ещё не запускался»", async ({ page, openApp }) => {
  await page.route(/\/units\?.*ref=/, (route) =>
    route.fulfill({ status: 403, json: { code: "PERMISSION_DENIED", message: "no" } }),
  );
  await openApp(`#rule=${RULE}&tab=runs`, "agents");
  await expect(page.getByRole("alert")).toHaveText("Запуски прочитались не все: Нет прав на это действие");
  await expect(page.getByText("Сценарий ещё не запускался")).toHaveCount(0);
});

test("отказ по полю-списку виден у поля", async ({ page, openApp, stand }) => {
  await page.route(/\/units\?.*kind=/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items: { uid: string; properties: Record<string, unknown> }[] };
    for (const u of body.items)
      if (u.uid === "work-task-codegen")
        u.properties["paramsSchema"] = {
          type: "object",
          properties: { files: { type: "array", items: { type: "string" }, "x-label": { text: "Файлы" } } },
        };
    await route.fulfill({ response: res, json: body });
  });
  await page.route(`${stand.url}/units`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          json: {
            done: [],
            failed: [{ index: 0, code: "VALIDATION_FAILED", message: "no", params: { param: "files" } }],
          },
        })
      : route.fallback(),
  );
  await openApp(`#rule=${RULE}`, "agents");
  await start(page).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Файлы").fill("a.txt, b.txt");
  await dialog.getByRole("button", { name: "Запустить", exact: true }).click();
  await expect(dialog).toContainText("Значение поля «Файлы» не подходит");
  await expect(dialog.getByLabel("Файлы")).toHaveAttribute("aria-invalid", "true");
});
