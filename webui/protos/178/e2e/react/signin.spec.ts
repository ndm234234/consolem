import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 177: окно входа в несколько доменов на путях контракта 0.100.0. Ответы доменов задаёт таблица стенда
// (api/server.js, SIGNIN_STAND); ссылка ?login=<состояние> кладёт домены в память браузера и сама нажимает «Войти»
test.use({ ui: "new" });

const HQ = "10.0.11.30";
const status = async (url: string, path: string) => (await fetch(`${url}${path}`)).status;
const signIn = async (url: string, password: string) => {
  const res = await fetch(`${url}/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "root", password, domains: [{ address: HQ }] }),
  });
  return ((await res.json()) as { domains: { outcome: string }[] }).domains.map((d) => d.outcome);
};
const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
const ENDED_TEXT = "Сессия закончилась. Войти снова, чтобы продолжить.";
const inConsole = (page: Page) => expect(page.getByRole("button", { name: /root/ })).toBeVisible();

test("Ответ каждого домена — в его строке; свой логин и пароль домена; консоль открывается с сессией", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("?login=partial");
  await expect(row(page, "Центральный офис")).toContainText("Вход выполнен");
  await expect(row(page, "Склад Подольск")).toContainText("Вход выполнен");
  await expect(row(page, "Филиал Казань")).toContainText("Отказ");
  await expect(row(page, "Санкт-Петербург")).toContainText("Нет ответа");
  await expect(row(page, "Филиал Екатеринбург")).toContainText("Заблокирован");
  await expect(row(page, "Новосибирск")).toContainText("Вход закрыт");
  await expect(page.getByText("Вход: 2 из 6")).toBeVisible();
  // У Казани своя пара: «Другой логин и пароль» входит только в этот домен
  const kzn = row(page, "Филиал Казань");
  await kzn.getByRole("button", { name: "Другой логин и пароль…" }).click();
  await kzn.getByLabel("Логин", { exact: true }).fill("kzn.admin");
  // Enter в своей паре входит только в этот домен, а не открывает консоль
  await kzn.getByLabel("Пароль", { exact: true }).fill("Kazan-2026");
  await kzn.getByLabel("Пароль", { exact: true }).press("Enter");
  await expect(kzn).toContainText("Вход выполнен");
  await expect(page.getByText("Вход: 3 из 6")).toBeVisible();
  await page.getByRole("button", { name: "Открыть консоль: 3 домена" }).click();
  await inConsole(page);
  expect(await status(stand.url, "/me")).toBe(200);
});

test("Код 2FA — в строке домена: неверный код виден у своего домена, верные коды открывают консоль", async ({
  page,
  openApp,
}) => {
  await openApp("?login=twofa");
  await expect(page.getByRole("heading", { name: "Код подтверждения" })).toBeVisible();
  await page.getByLabel(/^Код домена «Москва/).fill("123456");
  await page.getByLabel(/^Код домена «Калининград/).fill("111111");
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(row(page, "Москва")).toContainText("Вход выполнен");
  await expect(row(page, "Калининград")).toContainText("Неверный код");
  await page.getByLabel(/^Код домена «Калининград/).fill("246810");
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await inConsole(page);
});

test("Срок пароля кончился: правила домена до отправки, новый пароль — во всех отмеченных доменах", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("?login=password");
  await expect(page.getByRole("heading", { name: "Новый пароль" })).toBeVisible();
  await expect(row(page, "Тула")).toContainText("Срок пароля закончился");
  await page.getByLabel("Новый пароль", { exact: true }).fill("abc");
  await page.getByRole("button", { name: "Сменить пароль и войти" }).click();
  await expect(page.getByText("не короче 8 знаков")).toBeVisible();
  await page.getByLabel("Новый пароль", { exact: true }).fill("Fresh-Pass-2027");
  await page.getByLabel("Пароль ещё раз", { exact: true }).fill("Fresh-Pass-2027");
  await page.getByRole("button", { name: "Сменить пароль и войти" }).click();
  await inConsole(page);
  // Сервер принял новый пароль: прежний больше не подходит
  expect(await signIn(stand.url, "Stand-2026")).toEqual(["wrong"]);
  expect(await signIn(stand.url, "Fresh-Pass-2027")).toEqual(["done"]);
});

test("Подтверждение вторым человеком: тот же человек не подтверждает, другой — подтверждает", async ({
  page,
  openApp,
}) => {
  await openApp("?login=supervisor");
  await expect(row(page, "Ростов-на-Дону")).toContainText("Ждёт подтверждения");
  await page.getByLabel("Логин того, кто подтверждает").fill("root");
  await page.getByLabel("Пароль того, кто подтверждает", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Подтвердить вход" }).click();
  await expect(page.getByText("Этот человек не может подтвердить вход.", { exact: false })).toBeVisible();
  await page.getByLabel("Логин того, кто подтверждает").fill("supervisor");
  await page.getByLabel("Пароль того, кто подтверждает", { exact: true }).fill("supervisor");
  await page.getByRole("button", { name: "Подтвердить вход" }).click();
  await inConsole(page);
});

test("Выйти: сессии нет, окно входа; первый вход по адресу возвращает сессию, браузер помнит домен", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("");
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("button", { name: "Войти" })).toBeVisible();
  expect(await status(stand.url, "/me")).toBe(401);
  await page.getByLabel("Адрес сервера домена").fill(HQ);
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await inConsole(page);
  expect(await status(stand.url, "/me")).toBe(200);
  // Следующее окно входа помнит домен и его имя
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(row(page, "Центральный офис")).toContainText(HQ);
});

test("Выйти: сервер не закрыл сессию — консоль остаётся и говорит об этом", async ({ page, openApp, stand }) => {
  await openApp("");
  await page.route("**/session", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "UNAVAILABLE", message: "stand" }),
        })
      : route.continue(),
  );
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByText("Консоль не вышла: сервер не закрыл сессию.", { exact: false })).toBeVisible();
  await inConsole(page);
  expect(await status(stand.url, "/me")).toBe(200);
});

test("Сессия кончилась посреди работы: запрос с ответом 401 ведёт в окно входа со строкой о конце сессии", async ({
  page,
  openApp,
  stand,
}) => {
  // Казань стенда ждёт свой пароль: консоль открывается с двумя доменами из трёх
  await openApp("?login=start");
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await page.getByRole("button", { name: "Открыть консоль: 2 домена" }).click();
  await inConsole(page);
  await fetch(`${stand.url}/session`, { method: "DELETE" });
  // Следующий запрос консоли получает 401. Запрос, который консоль ещё не закончила, мог увести её раньше клика
  await page
    .getByRole("tab", { name: "Журнал" })
    .click({ timeout: 1000 })
    .catch(() => undefined);
  await expect(page.getByText(ENDED_TEXT)).toBeVisible();
  await expect(page.getByLabel("Логин", { exact: true })).toHaveValue("root");
});

test("Сессии нет уже при запуске: окно входа, а не «Сервер не ответил»", async ({ page, openApp, stand }) => {
  await openApp("?login=one");
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await inConsole(page);
  await fetch(`${stand.url}/session`, { method: "DELETE" });
  // Консоль открывают снова в новой вкладке, сессии нет: запуск получает 401. Браузер помнит вход — строка о конце сессии
  const again = await page.context().newPage();
  await again.goto(`${stand.url}/webui/dist/e2e/index.html`);
  await expect(again).toHaveURL(/[?&]login=ended/);
  await expect(again.getByText(ENDED_TEXT)).toBeVisible();
  await expect(again.getByText(/Сервер не ответил/)).toHaveCount(0);
});
