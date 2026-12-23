import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Выход из консоли: «Выйти», бездействие и конец сессии. Система умеет вход (контракт 0.100.0) — окно входа консоли, иначе —
// страница входа места из config.json. Само окно — signin.spec.ts
test.use({ ui: "new" });

const HOME = "/webui/dist/e2e/index.html";
const me = async (url: string) => (await fetch(`${url}/me`)).status;
async function pressExit(page: Page) {
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
}
// Датчик: время сброса тревоги
const SENSOR = "30000015-0000-4000-8000-000000000000";
/** Войти снова: домена браузер ещё не помнит. */
async function enter(page: Page) {
  await page.getByLabel("Адрес сервера домена").fill("10.0.11.30");
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
}
const signInWindow = (page: Page) => page.getByRole("form", { name: "Конфигуратор" });

/** Система без входа из консоли, как w2c и NGP сегодня; login — страница входа места, null — её нет. */
async function withoutSignIn(page: Page, url: string, login: string | null = "/their-login/") {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { reference } = JSON.parse(await readFile(file, "utf8")) as {
    reference: { capabilities: { operations: string[] } };
  };
  const operations = reference.capabilities.operations.filter((op) => !/sign(in|out)$/i.test(op));
  const capabilities = { ...reference.capabilities, operations };
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch: { reference: { capabilities } } }),
  });
  expect(res.ok).toBe(true);
  await page.route("**/config.json", (route) => route.fulfill({ json: { api: "/", login } }));
  await page.route("**/their-login/", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: "<h1>Вход места</h1>" }),
  );
}
const theirPage = (page: Page) => expect(page.getByRole("heading", { name: "Вход места" })).toBeVisible();

/** «Выйти из системы через: 1 минута»; время страницы ведёт сценарий. */
async function idleExit(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("consolem.p32.ws", JSON.stringify({ "ses.logout": 1 }));
  });
  await page.clock.install();
}
/** Сервер больше не знает сессии: следующий запрос консоли получает 401. */
async function endSession(page: Page) {
  await page.route(/\/(units|journal|me|kinds|reference)\b/, (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/problem+json",
      body: JSON.stringify({ code: "UNAUTHORIZED", message: "stand" }),
    }),
  );
  await page
    .getByRole("tab", { name: "Журнал" })
    .click({ timeout: 1000 })
    .catch(() => undefined);
}

test("Система без входа из консоли: «Выйти» ведёт на страницу входа места, сессию консоль не трогает", async ({
  page,
  stand,
}) => {
  await withoutSignIn(page, stand.url);
  const closed: string[] = [];
  page.on("request", (r) => r.method() === "DELETE" && closed.push(r.url()));
  await page.goto(`${stand.url}${HOME}`);
  await pressExit(page);
  await theirPage(page);
  expect(closed).toEqual([]);
});

for (const status of [404, 401])
  test(`Система без входа из консоли, сессии нет при запуске, GET /signin отвечает ${String(status)}: страница входа места, «Назад» не возвращает в окно`, async ({
    page,
    stand,
  }) => {
    await withoutSignIn(page, stand.url);
    const refuse = (code: number) => (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
      route.fulfill({
        status: code,
        contentType: "application/problem+json",
        body: JSON.stringify({ code: code === 401 ? "UNAUTHORIZED" : "NO_ROUTE", message: "stand" }),
      });
    await page.route(/\/(me|reference|kinds)(\?|$)/, refuse(401));
    await page.route("**/signin", refuse(status));
    await page.goto("about:blank");
    await page.goto(`${stand.url}${HOME}`);
    await theirPage(page);
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });

test("Система без входа из консоли: бездействие и конец сессии ведут на страницу входа места", async ({
  page,
  stand,
}) => {
  await withoutSignIn(page, stand.url);
  await idleExit(page);
  await page.goto(`${stand.url}${HOME}`);
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
  await page.clock.runFor(61_000);
  await theirPage(page);
  await page.goto(`${stand.url}${HOME}`);
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
  await endSession(page);
  await theirPage(page);
});

test("Система без входа из консоли, бездействие с правкой: вопрос браузера консоль на экране не держит", async ({
  page,
  stand,
}) => {
  await withoutSignIn(page, stand.url);
  await idleExit(page);
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.type());
    void d.dismiss();
  });
  await page.goto(`${stand.url}${HOME}#node=${SENSOR}`);
  await page
    .getByRole("main")
    .getByLabel(/Время сброса тревоги/)
    .fill("30");
  await page.clock.runFor(61_000);
  await theirPage(page);
  expect(asked).toEqual([]);
});

test("Нет ни входа из консоли, ни страницы входа места: консоль говорит о конце сессии, при запуске — «Повторить»", async ({
  page,
  stand,
}) => {
  await withoutSignIn(page, stand.url, null);
  await page.goto(`${stand.url}${HOME}`);
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
  await endSession(page);
  await expect(page.getByText("Сессия истекла — войдите снова", { exact: true })).toBeVisible();
  await page.route("**/signin", (route) =>
    route.fulfill({ status: 404, json: { code: "NO_ROUTE", message: "stand" } }),
  );
  await page.goto(`${stand.url}${HOME}`);
  // Пока сервер не ответил на /signin, на экране форма входа со своими пустыми alert — ищем по тексту
  await expect(
    page.getByRole("alert").filter({ hasText: "Система не поддерживает вход из этого окна." }),
  ).toBeVisible();
  await expect(signInWindow(page)).toHaveCount(0);
  // Человек вошёл в систему другим способом
  await page.unrouteAll();
  await page.route("**/config.json", (route) => route.fulfill({ json: { api: "/", login: null } }));
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
});

test("Правок нет: «Выйти» закрывает сессию без вопроса", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SENSOR}`);
  await pressExit(page);
  await expect(signInWindow(page)).toBeVisible();
  expect(await me(stand.url)).toBe(401);
});

test("Есть непримененные правки: «Остаться» — сессия жива, правка на месте; «Сбросить и выйти» — после входа правки нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${SENSOR}`);
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.type());
    void d.accept();
  });
  const field = page.getByRole("main").getByLabel(/Время сброса тревоги/);
  const was = await field.inputValue();
  expect(was).not.toBe("30");
  await field.fill("30");
  await expect(page.getByText("не применено", { exact: true })).toBeVisible();
  await pressExit(page);
  const question = page.getByRole("dialog", { name: "Выйти и сбросить незаконченное?" });
  await expect(question).toContainText("Неприменённые правки и незаконченные мастера пропадут.");
  await expect(question.getByRole("button")).toHaveText(["Остаться", "Сбросить и выйти"]);
  await question.getByRole("button", { name: "Остаться" }).click();
  await expect(question).toHaveCount(0);
  await expect(field).toHaveValue("30");
  expect(await me(stand.url)).toBe(200);
  await pressExit(page);
  await question.getByRole("button", { name: "Сбросить и выйти" }).click();
  await expect(signInWindow(page)).toBeVisible();
  expect(await me(stand.url)).toBe(401);
  // Браузер второй раз не спрашивает
  expect(asked).toEqual([]);
  // Человек вышел сам: строки о конце сессии нет
  await expect(page.getByText("Сессия закончилась.", { exact: false })).toHaveCount(0);
  // Возвращать нечего уже сейчас: после входа консоль могла бы вернуть правку позже, чем её ищет сценарий
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(SENSOR);
  await enter(page);
  await page.getByRole("button", { name: /root/ }).waitFor();
  await page.goto(`${stand.url}${HOME}#node=${SENSOR}`);
  await expect(field).toHaveValue(was);
  await expect(page.getByText("не применено", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Консоль вернула черновик", { exact: false })).toHaveCount(0);
});

test("«Сбросить и выйти», а сервер не закрыл сессию: консоль остаётся, правка на месте", async ({ page, openApp }) => {
  await openApp(`#node=${SENSOR}`);
  const field = page.getByRole("main").getByLabel(/Время сброса тревоги/);
  await field.fill("30");
  await page.route("**/session", (route) => route.fulfill({ status: 500, body: "" }));
  await pressExit(page);
  await page.getByRole("dialog").getByRole("button", { name: "Сбросить и выйти" }).click();
  await expect(page.getByText("Консоль не вышла: сервер не закрыл сессию.", { exact: false })).toBeVisible();
  await expect(field).toHaveValue("30");
});

test("Не применена правка правила: вопрос тот же, после входа правки нет", async ({ page, openApp }) => {
  await openApp();
  const rate = page.getByLabel("Запусков в минуту");
  const openRule = async () => {
    await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
    await page.getByRole("treeitem", { name: "Сирена по двери" }).click();
  };
  await openRule();
  const was = await rate.inputValue();
  expect(was).not.toBe("9");
  await rate.fill("9");
  await pressExit(page);
  const question = page.getByRole("dialog", { name: "Выйти и сбросить незаконченное?" });
  await expect(question.getByRole("button")).toHaveText(["Остаться", "Сбросить и выйти"]);
  await question.getByRole("button", { name: "Сбросить и выйти" }).click();
  await expect(signInWindow(page)).toBeVisible();
  await enter(page);
  await openRule();
  await expect(rate).toHaveValue(was);
});

test("Место со своей страницей входа: перед уходом тот же вопрос, во вкладке ничего не остаётся", async ({
  page,
  stand,
}) => {
  await withoutSignIn(page, stand.url);
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.type());
    void d.accept();
  });
  await page.goto(`${stand.url}${HOME}#node=${SENSOR}`);
  await page
    .getByRole("main")
    .getByLabel(/Время сброса тревоги/)
    .fill("30");
  await pressExit(page);
  await page.getByRole("dialog").getByRole("button", { name: "Сбросить и выйти" }).click();
  await theirPage(page);
  expect(asked).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(SENSOR);
});

test("Бездействие: консоль закрывает сессию и показывает окно входа", async ({ page, stand }) => {
  await idleExit(page);
  await page.goto(`${stand.url}${HOME}`);
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
  await page.clock.runFor(50_000);
  await expect(signInWindow(page)).toHaveCount(0);
  await page.clock.runFor(11_000);
  await expect(page.getByText("Сессия закончилась.", { exact: false })).toBeVisible();
  expect(await me(stand.url)).toBe(401);
});

test("Бездействие с непримененной правкой: вопрос браузера консоль на экране не держит", async ({ page, stand }) => {
  await idleExit(page);
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.type());
    void d.dismiss();
  });
  await page.goto(`${stand.url}${HOME}#node=${SENSOR}`);
  await page
    .getByRole("main")
    .getByLabel(/Время сброса тревоги/)
    .fill("30");
  await page.clock.runFor(61_000);
  await expect(page.getByText("Сессия закончилась.", { exact: false })).toBeVisible();
  expect(asked).toEqual([]);
  expect(await me(stand.url)).toBe(401);
  // Человек выходить не просил: правка возвращается после входа с этим же логином
  await enter(page);
  await expect(page.getByText("Консоль вернула черновик вкладки: 1 объект")).toBeVisible();
});

test("Сервер закрыл сессию, но ответ на выход потерян: окно входа, а не консоль без сессии", async ({
  page,
  stand,
}) => {
  await page.goto(`${stand.url}${HOME}`);
  await page.route("**/session", async (route) => {
    await route.fetch();
    // Консоль узнаёт о 401 раньше, чем получает ответ на выход
    await page.getByRole("tab", { name: "Журнал" }).click();
    await route.fulfill({ status: 504, body: "" });
  });
  await pressExit(page);
  await expect(signInWindow(page)).toBeVisible();
});

test("Сервер не отвечает на «Сбросить и выйти»: консоль ждёт 5 с, остаётся и говорит об этом, правка на месте", async ({
  page,
  stand,
}) => {
  await page.clock.install();
  await page.goto(`${stand.url}${HOME}#node=${SENSOR}`);
  const field = page.getByRole("main").getByLabel(/Время сброса тревоги/);
  await field.fill("30");
  await page.route("**/session", () => undefined);
  await pressExit(page);
  await page.getByRole("dialog").getByRole("button", { name: "Сбросить и выйти" }).click();
  await page.clock.runFor(5_100);
  await expect(page.getByText("Консоль не вышла: сервер не закрыл сессию.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
  await expect(field).toHaveValue("30");
});

test("Исключили сервер, через который вошла консоль: сессия закрыта, окно входа", async ({ page, openApp, stand }) => {
  const OWN = "20000001-0000-4000-8000-000000000000";
  await openApp(`#node=${OWN}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Исключить из домена" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Исключить" }).click();
  await expect(page.getByText("Сессия закончилась.", { exact: false })).toBeVisible();
  expect(await me(stand.url)).toBe(401);
});

test("Нет доступа к консоли: «Выйти» закрывает сессию и открывает окно входа", async ({ page, stand }) => {
  await fetch(`${stand.url}/test/act-as`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "contractor" }),
  });
  await page.goto(`${stand.url}${HOME}`);
  await expect(page.getByText("Нет доступа к консоли")).toBeVisible();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await expect(signInWindow(page)).toBeVisible();
  expect(await me(stand.url)).toBe(401);
});

test("Показ «Обучения» выхода из системы не предлагает", async ({ page, openApp }) => {
  await openApp("?demo");
  await page.getByRole("button", { name: /root/ }).click();
  await expect(page.getByLabel("Язык")).toBeVisible();
  await expect(page.getByRole("button", { name: "Выйти", exact: true })).toHaveCount(0);
});
