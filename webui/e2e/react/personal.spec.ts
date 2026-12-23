import type { Page } from "@playwright/test";
import { clickAssistant, expect, test } from "../stand.ts";

// Общий компьютер: незаконченные мастера и разговоры с Ассистентом живут, пока открыта вкладка, «Выйти» их удаляет.
// Паролей и ключей в хранилище браузера нет никогда
test.use({ ui: "new", viewport: { width: 1800, height: 900 } });

const DOMAIN = "10000001-0000-4000-8000-000000000000";
const CAMERA = "30000041-0000-4000-8000-000000000000";
/** Окно детектора лиц */
const FACE = "30000013-0072-4000-8000-000000000002";
const rail = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Разделы", exact: true }).getByText(name).click();
const docks = (page: Page) =>
  page.getByRole("status").filter({ has: page.getByRole("button", { name: "Продолжить" }) });
const assistant = (page: Page) => page.getByRole("complementary", { name: "Ассистент" });
const history = async (page: Page) => {
  await clickAssistant(page);
  await assistant(page).getByRole("button", { name: "История разговоров", exact: true }).click();
};
const TALK = "покажи камеры без детектора движения";

/** Всё, что браузер хранит для консоли. */
const stored = (page: Page) =>
  page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
/** «Выйти»; reset — начатое есть, и консоль спрашивает о нём. */
async function leave(page: Page, who: string, reset: boolean) {
  await page.getByRole("button", { name: new RegExp(who) }).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  if (reset) await page.getByRole("button", { name: "Сбросить и выйти" }).click();
  await expect(page.getByRole("form", { name: "Конфигуратор" })).toBeVisible();
}
/** Войти: root и admin — администраторы, им видно одно и то же. */
async function enter(page: Page, to: string) {
  const address = page.getByLabel("Адрес сервера домена");
  if (await address.isVisible()) await address.fill("10.0.11.30");
  await page.getByLabel("Логин", { exact: true }).fill(to);
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(to) })).toBeVisible();
}

/** Адреса в мастере серверов; мастер свёрнут. */
async function beginServers(page: Page) {
  const box = page.getByRole("dialog");
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Серверы…" }).click();
  await box.getByLabel("Адреса серверов").fill("10.30.0.13");
  await box.getByRole("button", { name: /^Закрыть/ }).click();
}
async function talk(page: Page) {
  await clickAssistant(page);
  const field = assistant(page).getByRole("textbox").first();
  await field.fill(TALK);
  await field.press("Enter");
  await expect(page.getByText(/^Ассистент: \d+/)).toBeVisible();
  await field.press("Escape");
}
/** Ни мастеров, ни разговоров. */
async function expectNothing(page: Page) {
  await rail(page, "Автоматизация");
  await expect(page.getByRole("button", { name: "Правило", exact: true })).toBeVisible();
  await expect(docks(page)).toHaveCount(0);
  await history(page);
  // История открыта: в ней только пустой разговор, который начала сама панель
  await expect(assistant(page).getByRole("button", { name: /^Новый разговор \d/ })).toBeVisible();
  await expect(assistant(page).getByText(TALK)).toHaveCount(0);
  // Строки мастеров грузятся отдельно: к этому времени прежняя уже была бы видна
  await expect(docks(page)).toHaveCount(0);
}

test("«Выйти» удаляет мастера и разговоры: их нет ни в браузере, ни у другого, ни у того же человека", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  const box = page.getByRole("dialog");
  await beginServers(page);
  // Мастер правила
  await rail(page, "Автоматизация");
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await box.getByText("По расписанию", { exact: true }).first().click();
  await box.getByRole("button", { name: "Далее" }).click();
  await box.getByRole("button", { name: /^Закрыть/ }).click();
  await expect(docks(page)).toHaveCount(2);
  await talk(page);
  // Перезагрузка — не выход: начатое на месте
  await page.reload();
  await expect(docks(page)).toHaveCount(2);
  await history(page);
  await expect(assistant(page).getByText(TALK).first()).toBeVisible();
  await expect(assistant(page).getByText("Консоль хранит историю, пока открыта эта вкладка.")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await stored(page)).toContain("10.30.0.13");

  await leave(page, "root", true);
  const left = await stored(page);
  for (const word of ["10.30.0.13", TALK, "cfg.wz.", "consolem.next.assist\\"]) expect(left).not.toContain(word);
  await enter(page, "admin");
  await expectNothing(page);
  await leave(page, "admin", false);
  await enter(page, "root");
  await expectNothing(page);
});

test("только начатый мастер, правок нет: «Выйти» спрашивает, «Остаться» — мастер на месте", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await beginServers(page);
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  const question = page.getByRole("dialog", { name: "Выйти и сбросить незаконченное?" });
  await expect(question).toContainText("незаконченные мастера пропадут");
  await question.getByRole("button", { name: "Остаться" }).click();
  await docks(page).getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByRole("dialog").getByLabel("Адреса серверов")).toHaveValue("10.30.0.13");
});

test("незаконченное в другой вкладке: «Выйти» спрашивает о нём, и та вкладка уходит к входу без записей", async ({
  page,
  openApp,
  context,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  const other = await context.newPage();
  const asked: string[] = [];
  other.on("dialog", (d) => {
    asked.push(d.type());
    void d.dismiss();
  });
  await other.goto(page.url());
  await beginServers(other);
  const records = await other.evaluate(() => Object.entries(sessionStorage) as [string, string][]);
  const press = async () => {
    await page.getByRole("button", { name: /root/ }).click();
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
  };
  await press();
  const question = page.getByRole("dialog", { name: "Выйти и сбросить незаконченное?" });
  await expect(question).toContainText("В другой вкладке консоли есть неприменённые правки или незаконченные мастера.");
  await question.getByRole("button", { name: "Остаться" }).click();
  await expect(docks(other)).toHaveCount(1);
  await press();
  await question.getByRole("button", { name: "Сбросить и выйти" }).click();
  for (const tab of [page, other]) {
    await expect(tab.getByRole("form", { name: "Конфигуратор" })).toBeVisible();
    expect(await stored(tab)).not.toContain("10.30.0.13");
  }
  // Человек вышел сам: ни вопроса браузера, ни слов о конце сессии
  expect(asked).toEqual([]);
  await expect(other.getByText("Сессия закончилась.", { exact: false })).toHaveCount(0);

  // Браузер восстановил вкладку, закрытую до выхода: её записей нет и до входа, и после него
  const restored = await context.newPage();
  await restored.addInitScript((all) => {
    if (sessionStorage.getItem("seen")) return;
    for (const [key, value] of all) sessionStorage.setItem(key, value);
    sessionStorage.setItem("seen", "1");
  }, records);
  await restored.goto(page.url());
  await expect(restored.getByRole("form", { name: "Конфигуратор" })).toBeVisible();
  expect(await stored(restored)).not.toContain("10.30.0.13");
});

test("сессия кончилась сама: мастер ждёт того же человека; сервер не закрыл сессию — мастер на месте", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await beginServers(page);
  await page.route("**/session", (route) => route.fulfill({ status: 500, body: "" }));
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await page.getByRole("button", { name: "Сбросить и выйти" }).click();
  await expect(page.getByText("Консоль не вышла: сервер не закрыл сессию.", { exact: false })).toBeVisible();
  await expect(docks(page)).toHaveCount(1);
  expect(await stored(page)).toContain("10.30.0.13");
  await page.unroute("**/session");

  // Сессию закрыл сервер; на вопрос браузера человек отвечает «Уйти»
  page.on("dialog", (d) => void d.accept());
  await page.evaluate(async () => {
    await fetch("/session", { method: "DELETE" });
  });
  await rail(page, "Журнал");
  await expect(page.getByText("Сессия закончилась.", { exact: false })).toBeVisible();
  await enter(page, "root");
  await page.goto(`${new URL(page.url()).origin}/webui/dist/e2e/index.html#node=${DOMAIN}&tab=gen`);
  await docks(page).getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByRole("dialog").getByLabel("Адреса серверов")).toHaveValue("10.30.0.13");
});

test("закрыли вкладку без «Выйти»: в новой вкладке мастеров и разговоров нет", async ({ page, openApp, context }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  const closed = await context.newPage();
  await closed.goto(page.url());
  await beginServers(closed);
  await talk(closed);
  expect(await stored(closed)).toContain("10.30.0.13");
  await closed.close();
  const other = await context.newPage();
  await other.goto(page.url());
  await expectNothing(other);
  expect(await stored(other)).not.toContain("10.30.0.13");
});

test("записи прежней версии, с паролями, консоль удаляет при первом открытии", async ({ page, openApp }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seen")) return;
    sessionStorage.setItem("seen", "1");
    localStorage.setItem("cfg.wz.object@u-1", '{"values":{"password":"Qw7zz9"}}');
    localStorage.setItem("cfg.wz.access", '{"import":{"text":"Qw7zz9"}}');
    localStorage.setItem("consolem.next.assist@u-1", '[{"title":"Qw7zz9"}]');
    localStorage.setItem("consolem.next.assist.width", "480");
  });
  await openApp();
  await expect(page.getByRole("button", { name: /root/ })).toBeVisible();
  const now = await stored(page);
  expect(now).not.toContain("Qw7zz9");
  expect(now).toContain("consolem.next.assist.width");
});

test("пароль распознавателя: в браузере его нет, после перезагрузки мастер просит его снова", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${FACE}`);
  await page.getByRole("button", { name: "Добавить распознаватель…" }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("button", { name: /^Внешний распознаватель/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Адрес", { exact: true }).fill("10.20.1.41");
  await wizard.getByLabel("Пароль", { exact: true }).fill("Qw7zz9");
  const again = wizard.getByText("Ввести пароль или секрет снова. Черновик не хранит их");
  await expect(again).toHaveCount(0);
  await wizard.getByRole("button", { name: /^Закрыть/ }).click();
  const kept = await stored(page);
  expect(kept).toContain("10.20.1.41");
  expect(kept).not.toContain("Qw7zz9");
  await page.reload();
  await docks(page).getByRole("button", { name: "Продолжить" }).click();
  await expect(wizard.getByLabel("Адрес", { exact: true })).toHaveValue("10.20.1.41");
  await expect(again).toBeVisible();
  // Молча создать распознаватель без пароля нельзя
  const add = wizard.getByRole("button", { name: "Добавить", exact: true });
  await expect(add).toBeDisabled();
  await wizard.getByLabel("Пароль", { exact: true }).fill("Qw7zz9");
  await expect(add).toBeEnabled();
  // Полоса на месте: поля под рукой не сдвигаются
  await expect(again).toBeVisible();
});

test("новая роль с новым пользователем: пароля в браузере нет, после перезагрузки мастер просит его снова", async ({
  page,
  openApp,
}) => {
  await openApp();
  await rail(page, "Права");
  await page.getByRole("button", { name: "Новая роль", exact: true }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее" });
  await wizard.getByLabel("Имя роли").fill("Смена 2");
  await next.click();
  await next.click();
  await wizard.getByRole("button", { name: "Новый пользователь", exact: true }).click();
  await wizard.getByLabel("Логин", { exact: true }).fill("smena2");
  await wizard.getByLabel("Пароль", { exact: true }).fill("Strong-Qw7zz9");
  await wizard.getByLabel("Пароль ещё раз").fill("Strong-Qw7zz9");
  await next.click();
  await expect(wizard.getByRole("button", { name: "В черновик" })).toBeVisible();
  const kept = await stored(page);
  expect(kept).toContain("smena2");
  expect(kept).not.toContain("Qw7zz9");
  await page.reload();
  await docks(page).getByRole("button", { name: "Продолжить" }).click();
  // Мастер был на «Проверке», а вернулся туда, где вводят пароль
  await expect(wizard.getByText("Консоль не хранит введённый пароль. Ввести его ещё раз")).toBeVisible();
  await expect(wizard.getByLabel("Логин", { exact: true })).toHaveValue("smena2");
  await expect(wizard.getByLabel("Пароль", { exact: true })).toHaveValue("");
  await expect(next).toBeDisabled();
});

test("веб-запрос в мастере детекторов: адреса, заголовков и тела в браузере нет, мастер ждёт их снова", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее" });
  await wizard.getByRole("radio", { name: /^Движение Детектор/ }).check();
  await next.click();
  await next.click();
  await wizard.getByRole("button", { name: /^Настроить подробно/ }).click();
  await wizard.getByLabel("Вид пункта 1").selectOption("Веб-запрос");
  await wizard.getByLabel("Адрес (URL)").fill("https://example.org/Qw7zz9");
  await wizard.getByLabel("Заголовки").fill("Authorization: Bearer Qw7zz9");
  await wizard.getByLabel("Тело запроса").fill("Qw7zz9");
  await next.click();
  await expect(wizard.getByRole("button", { name: /^Создать/ })).toBeEnabled();
  await wizard.getByRole("button", { name: /^Закрыть/ }).click();
  const kept = await stored(page);
  expect(kept).toContain("cfg.detWizard");
  expect(kept).not.toContain("Qw7zz9");
  await page.reload();
  await docks(page).getByRole("button", { name: "Продолжить" }).click();
  // Мастер был на «Проверке»: без адреса туда не попасть, и в обход шага «Правило» тоже
  await expect(wizard.getByText("Ввести адрес, заголовки и тело веб-запроса снова.")).toBeVisible();
  await expect(next).toBeDisabled();
  await wizard.getByRole("button", { name: "Назад" }).click();
  await expect(wizard.getByRole("button", { name: /Проверка$/ })).toBeDisabled();
  await next.click();
  await wizard.getByLabel("Адрес (URL)").fill("https://example.org/hook");
  await expect(next).toBeEnabled();
});

test("импорт пользователей: текста с паролями в браузере нет", async ({ page, openApp }) => {
  await openApp();
  await rail(page, "Права");
  await page.getByRole("tab", { name: /^Пользователи/ }).click();
  await page.getByRole("button", { name: "Импорт CSV" }).click();
  const wizard = page.getByRole("dialog");
  const text = "login;name;password\nnew1;Новый;Qw7zz9";
  await wizard.getByRole("textbox").fill(text);
  await wizard.getByRole("button", { name: /^Закрыть/ }).click();
  expect(await stored(page)).not.toContain("Qw7zz9");
  // Страницу не перезагружали: текст ещё в памяти
  await docks(page).getByRole("button", { name: "Продолжить" }).click();
  await expect(wizard.getByRole("textbox")).toHaveValue(text);
});
