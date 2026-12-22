import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 186: «Обзор» агентов и «Учётные записи». Набор agents объявляет задания, сценарии и профили agent.*/1,
// demo — ни того, ни другого
test.use({ ui: "new" });
/** «Автоматизация» открывается на «Обзоре» */
const overview = (page: Page) => page.getByRole("tab", { name: "Автоматизация" }).click();
const accountsRow = (page: Page) => page.getByRole("treeitem", { name: "Учётные записи" });
async function accounts(page: Page) {
  await overview(page);
  await accountsRow(page).click();
}

interface Unit {
  uid: string;
  name: string;
  properties: Record<string, unknown>;
  secrets?: Record<string, boolean>;
}
const list = async (url: string, profile: string) => {
  const res = await fetch(`${url}/units?implements=${profile}&limit=1000`);
  return ((await res.json()) as { items: Unit[] }).items;
};
const names = async (url: string, profile: string) => (await list(url, profile)).map((u) => u.name);
const named = async (url: string, profile: string, name: string) =>
  (await list(url, profile)).find((u) => u.name === name);

const AI = "agent.account/1";
const GIT = "agent.gitAccount/1";
const SKILL = "agent.skill/1";
const ASK = "agent.question/1";
const LIMIT = "Увеличить предел памяти до 32 МБ?";

const row = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(name) });
const ask = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text });
const press = (scope: Locator, name: string) => scope.getByRole("button", { name, exact: true }).click();
/** Страница спрашивает сервер: пути запросов, которые относятся к агентам */
function agentCalls(page: Page) {
  const seen: string[] = [];
  page.on("request", (r) => {
    const { pathname, searchParams } = new URL(r.url());
    if (/^\/(agt|assist)\//.test(pathname) || /agent|account|skill/i.test(searchParams.get("kind") ?? ""))
      seen.push(pathname + (searchParams.get("kind") ?? ""));
  });
  return seen;
}

test("система без заданий и сценариев: ни «Важного», ни «Учётных записей», ни запросов о них", async ({
  page,
  openApp,
}) => {
  const calls = agentCalls(page);
  await openApp();
  await overview(page);
  await expect(page.getByRole("heading", { name: "Обзор", exact: true })).toBeVisible();
  await expect(page.getByText("Учётные записи", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /^Важное/ })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("только один из двух видов: система без сценариев не показывает и остальные три места", async ({
  page,
  openApp,
}) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items: { implements?: string[] }[] };
    const items = body.items.filter((k) => !JSON.stringify(k).includes("core.task/1"));
    expect(items.length).toBeLessThan(body.items.length);
    await route.fulfill({ response: res, json: { ...body, items } });
  });
  await openApp("", "agents");
  await overview(page);
  await expect(page.getByRole("heading", { name: "Обзор", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Важное/ })).toHaveCount(0);
  await expect(page.getByText("Учётные записи", { exact: true })).toHaveCount(0);
});

test("«Важное»: самый старый вопрос первым и с временем ожидания; ответ закрывает вопрос на сервере", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("", "agents");
  await overview(page);
  await expect(page.getByRole("tab", { name: "Важное · 2" })).toHaveAttribute("aria-selected", "true");
  // Хода работ у системы нет: это не ошибка, его вкладок и карточек просто нет
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /^(Идёт|Закрыто|Сессии CLI|Показатели)/ })).toHaveCount(0);
  const waits = page.getByRole("listitem").filter({ has: page.getByRole("time") });
  await expect(waits).toHaveCount(2);
  await expect(waits.nth(0)).toContainText(LIMIT);
  await expect(waits.nth(1)).toContainText("git ls-remote --heads");
  const since: string[] = [];
  for (const at of await waits.getByRole("time").all()) since.push((await at.getAttribute("datetime")) ?? "");
  expect(since).toEqual([...since].sort());
  for (const at of await waits.getByRole("time").all()) await expect(at).toHaveText(/^Ждёт (\d+ (мин|ч|дн)|меньше)/);

  // Свои слова: пустой ответ не отправить
  const limit = ask(page, LIMIT);
  await press(limit, "Ответить иначе…");
  await expect(limit.getByRole("button", { name: "Отправить ответ" })).toBeDisabled();
  await limit.getByRole("textbox", { name: "Ваш ответ исполнителю…" }).fill("Поставить 24 МБ");
  await press(limit, "Отправить ответ");
  await expect.poll(() => names(stand.url, ASK)).toEqual(["Проверить доступ к репозиторию"]);
  await expect(page.getByRole("tab", { name: "Важное · 1" })).toBeVisible();
  await press(ask(page, "Разрешить команду?"), "Запретить");
  await expect.poll(() => names(stand.url, ASK)).toEqual([]);
  // Вопросов и сбоев нет — вкладка говорит об этом
  await expect(page.getByRole("tab", { name: "Важное", exact: true })).toBeVisible();
  await expect(page.getByText("Агенты не ждут вашего ответа.")).toBeVisible();
});

test("«Важное»: сервер не принял ответ — причина в уведомлении, вопрос остаётся", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await overview(page);
  const limit = ask(page, LIMIT);
  await expect(limit).toBeVisible();
  await page.route(/\/actions\/answer/, (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/problem+json",
      json: { type: "about:blank", status: 404, code: "NOT_FOUND", title: "Не найдено" },
    }),
  );
  await press(limit, "Согласиться");
  await expect(page.getByText(/^Сервер не принял ответ/)).toBeVisible();
  await expect(limit).toBeVisible();
  expect(await names(stand.url, ASK)).toHaveLength(2);
});

test("ход работ не прочитан — ошибка на экране, вопросы и обзор правил остаются", async ({ page, openApp }) => {
  await page.route(/\/agt\/overview/, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/problem+json",
      json: { type: "about:blank", status: 500, code: "INTERNAL", title: "Сбой" },
    }),
  );
  await openApp("", "agents");
  await overview(page);
  await expect(page.getByRole("alert")).toContainText("Консоль не прочитала ход работ агентов", { timeout: 20_000 });
  await expect(ask(page, LIMIT)).toBeVisible();
  await page.getByRole("tab", { name: "Правила", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Правила", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("«Важное»: вопросы не прочитаны — ошибка на экране, «всё спокойно» страница не говорит", async ({
  page,
  openApp,
}) => {
  await page.route(/\/units\?.*agent\.question/, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/problem+json",
      json: { type: "about:blank", status: 500, code: "INTERNAL", title: "Сбой" },
    }),
  );
  await openApp("", "agents");
  await overview(page);
  await expect(page.getByRole("alert").filter({ hasText: "Консоль не прочитала вопросы агентов" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Агенты не ждут вашего ответа.")).toHaveCount(0);
});

test("«Важное»: сбой учётной записи виден и ведёт на «Учётные записи», «Назад» возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("", "agents");
  await overview(page);
  const git = await named(stand.url, GIT, "GitHub · чтение");
  // Ключ стёрли, и проверка доступа не прошла
  const head = { "Content-Type": "application/json" };
  const at = `${stand.url}/units/${git?.uid ?? ""}`;
  const etag = (await fetch(at)).headers.get("etag") ?? "";
  const body = JSON.stringify({ properties: { secret: null } });
  expect((await fetch(at, { method: "PATCH", headers: { ...head, "If-Match": etag }, body })).ok).toBe(true);
  const check = await fetch(`${at}/actions/check`, { method: "POST", headers: head, body: '{"params":{}}' });
  expect(check.ok).toBe(true);
  const broken = ask(page, "Учётная запись Git");
  await expect(broken).toContainText("Последняя проверка доступа закончилась ошибкой");
  await expect(page.getByRole("tab", { name: "Важное · 3" })).toBeVisible();
  await press(broken, "Открыть учётные записи");
  await expect(page.getByRole("heading", { name: "Учётные записи", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("tab", { name: "Важное · 3" })).toBeVisible();
});

test("учётная запись ИИ: создать, проверить, выключить, удалить; ключа нет ни на экране, ни в ответах", async ({
  page,
  openApp,
  stand,
}) => {
  const KEY = "sk-e2e-proverka";
  const said: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/units")) said.push(r.text().catch(() => ""));
  });
  await openApp("", "agents");
  await accounts(page);
  await expect(row(page, "claude-pro-main")).toBeVisible();
  await page.getByRole("button", { name: "Добавить учётную запись", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя", { exact: true }).fill("Моя запись");
  await dialog.getByLabel("Провайдер").selectOption({ label: "Custom" });
  await dialog.getByLabel("Адрес API, если он свой").fill("https://one.example/v1");
  await dialog.getByLabel("Ключ / токен", { exact: true }).fill(KEY);
  await press(dialog, "Сохранить");
  await expect(dialog.getByText("Укажите имя: строчные латинские буквы")).toBeVisible();
  await dialog.getByLabel("Имя", { exact: true }).fill("svoya-1");
  await press(dialog, "Сохранить");
  await expect(dialog).toHaveCount(0);
  const mine = row(page, "svoya-1");
  await expect(mine).toContainText("ключ задан");
  expect(await named(stand.url, AI, "svoya-1")).toMatchObject({
    properties: { vendor: "custom", accessKind: "api_key", baseUrl: "https://one.example/v1" },
    secrets: { secret: true },
  });

  await press(mine, "Проверить");
  await expect(page.getByText(/^Проверка «svoya-1»: вход принят/)).toBeVisible();
  await press(mine, "Выкл");
  await expect(mine).toContainText("Отключена");
  await expect.poll(async () => (await named(stand.url, AI, "svoya-1"))?.properties["enabled"]).toBe(false);

  await press(mine, "Удалить");
  await expect(dialog).toContainText("Удалить учётную запись «svoya-1»?");
  await press(dialog, "Удалить");
  await expect(mine).toHaveCount(0);
  await expect.poll(() => names(stand.url, AI)).toEqual(["claude-pro-main", "openai-api-prod"]);
  expect((await Promise.all(said)).join("\n")).not.toContain(KEY);
  await expect(page.locator("body")).not.toContainText(KEY);
});

test("учётная запись ИИ: новый адрес без ключа сервер не берёт — форма просит ключ заново", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("", "agents");
  await accounts(page);
  await press(row(page, "openai-api-prod"), "Изменить");
  const dialog = page.getByRole("dialog");
  // У своего адреса есть поле, только когда провайдер — свой
  await dialog.getByLabel("Провайдер").selectOption({ label: "Custom" });
  await dialog.getByLabel("Адрес API, если он свой").fill("https://chuzhoj.example/v1");
  await press(dialog, "Сохранить");
  await expect(dialog.getByRole("alert")).toContainText("Введите ключ или пароль заново");
  expect((await named(stand.url, AI, "openai-api-prod"))?.properties["baseUrl"]).toBe("https://api.openai.com/v1");
  await dialog.getByLabel("Ключ / токен", { exact: true }).fill("sk-e2e-novyj");
  await press(dialog, "Сохранить");
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () => (await named(stand.url, AI, "openai-api-prod"))?.properties["baseUrl"])
    .toBe("https://chuzhoj.example/v1");
});

test("учётная запись ИИ: правка без изменений не трогает того, чего в форме нет", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await accounts(page);
  const before = await named(stand.url, AI, "claude-pro-main");
  await press(row(page, "claude-pro-main"), "Изменить");
  const dialog = page.getByRole("dialog");
  await press(dialog, "Сохранить");
  await expect(dialog).toHaveCount(0);
  const after = await named(stand.url, AI, "claude-pro-main");
  expect(after?.properties).toMatchObject(before?.properties ?? {});
});

test("учётная запись Git: проверить, сменить сервер без ключа — отказ, удалить", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await accounts(page);
  const git = row(page, "GitHub · чтение");
  await press(git, "Проверить");
  await expect(page.getByText(/^Проверка «GitHub · чтение»: доступ к team\/console есть/)).toBeVisible();
  await press(git, "Изменить");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Сервер, можно с портом").fill("git.example");
  await press(dialog, "Сохранить");
  await expect(dialog.getByRole("alert")).toContainText("Введите ключ или токен заново");
  expect((await named(stand.url, GIT, "GitHub · чтение"))?.properties["host"]).toBe("github.com");
  await press(dialog, "Отмена");
  await press(git, "Удалить");
  await press(page.getByRole("dialog"), "Удалить");
  await expect(page.getByText("Учётных записей Git ещё нет.")).toBeVisible();
  expect(await names(stand.url, GIT)).toEqual([]);
});

test("файлы навыков: создать, занятое имя, изменить, загрузить с диска, удалить", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await accounts(page);
  const dialog = page.getByRole("dialog");
  const create = async (name: string, text: string) => {
    await page.getByRole("button", { name: "Создать", exact: true }).click();
    await dialog.getByLabel("Имя файла").fill(name);
    await dialog.getByLabel(/^Содержимое/).fill(text);
    await press(dialog, "Сохранить");
  };
  await create("../etc/passwd", "x");
  await expect(dialog.getByRole("alert")).toContainText("Укажите имя файла латинскими буквами");
  await press(dialog, "Отмена");
  await create("code-review.md", "x");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await press(dialog, "Отмена");
  await create("go-review.md", "Щи");
  await expect(dialog).toHaveCount(0);
  const mine = row(page, "go-review.md");
  await expect(mine).toContainText("4 Б");

  await press(mine, "Изменить");
  await expect(dialog.getByLabel(/^Содержимое/)).toHaveValue("Щи");
  await dialog.getByLabel(/^Содержимое/).fill("Щи да каша");
  await press(dialog, "Сохранить");
  await expect
    .poll(async () => (await named(stand.url, SKILL, "go-review.md"))?.properties["content"])
    .toBe("Щи да каша");

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "disk.md", mimeType: "text/markdown", buffer: Buffer.from("# С диска") });
  await expect(row(page, "disk.md")).toBeVisible();
  expect((await named(stand.url, SKILL, "disk.md"))?.properties["content"]).toBe("# С диска");

  await press(mine, "Удалить");
  await press(dialog, "Удалить");
  await expect(mine).toHaveCount(0);
  await expect.poll(async () => (await names(stand.url, SKILL)).sort()).toEqual(["code-review.md", "disk.md"]);
});
