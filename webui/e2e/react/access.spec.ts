import type { Page } from "@playwright/test";
import { clickApply, expect, skipCountdown, test } from "../stand.ts";

test.use({ ui: "new" });

interface User {
  id: string;
  login: string;
  email: string;
  enabled: boolean;
  roleIds: string[];
  hasPassword?: boolean;
}
const OPERATOR = "80000003-0000-4000-8000-000000000000";
const users = async (url: string, login: string) =>
  ((await (await fetch(`${url}/access/users?limit=1000`)).json()) as { items: User[] }).items.find(
    (u) => u.login === login,
  );
interface Role {
  id: string;
  name: string;
  folderAccess: Record<string, Record<string, string>>;
}
const roles = async (url: string) => ((await (await fetch(`${url}/access`)).json()) as { roles: Role[] }).roles;

const open = async (page: Page, ...path: string[]) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  for (const name of path) await page.getByRole("treeitem").filter({ hasText: name }).first().click();
};
const tab = (page: Page, name: string) => page.locator("main").getByRole("tab", { name }).click();
const openUser = async (page: Page, login: string) => {
  await open(page, "Пользователи");
  await page.getByPlaceholder("Поиск по логину").fill(login);
  await page.getByRole("button", { name: login, exact: true }).click();
};
/** Кнопка «Применить» в окне плана. */
const planApply = async (page: Page) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  return page.getByRole("dialog").getByRole("button", { name: "Применить", exact: true });
};
const apply = async (page: Page) => clickApply(await planApply(page));
/** Сервер записал черновик. Окно плана закрывается после ответа, а пока оно открыто, кнопки под ним по роли не найти. */
async function noDraft(page: Page) {
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
}

test("черновик: новый пользователь и правка старого уходят одним «Применить»", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "admin");
  await page.getByLabel("E-mail").fill("boss@example.com");
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByLabel("Логин").fill("tester");
  await wizard.getByRole("button", { name: "Сгенерировать" }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("checkbox", { name: /^Оператор/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "В черновик" }).click();
  await expect(page.getByText("Черновик: 4 изменения")).toBeVisible();
  expect(await users(stand.url, "tester")).toBeUndefined();

  let sent = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/access/apply")) sent++;
  });
  await apply(page);
  await noDraft(page);
  expect(sent).toBe(1);
  expect((await users(stand.url, "admin"))?.email).toBe("boss@example.com");
  expect((await users(stand.url, "tester"))?.roleIds).toEqual([OPERATOR]);
});

test("права роли на папку: план называет «было → станет», сброс ничего не пишет", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Оператор");
  await tab(page, "Папки устройств");
  const cell = page.getByRole("gridcell", { name: "Инвентаризация, Камеры" });
  await cell.click();
  await page.getByRole("menuitemradio", { name: "Полный" }).click();
  await expect(cell).toHaveText("Полный");
  await page.getByRole("button", { name: "Применить…" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText("«Инвентаризация», камеры: не задано → Полный");
  await plan.locator(".cfoot").getByRole("button", { name: "Закрыть" }).click();
  await page.getByRole("button", { name: "Сбросить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Сбросить" }).click();
  await noDraft(page);
  await expect(cell).toHaveText("Просмотр");
  const folders = (await roles(stand.url)).find((r) => r.id === OPERATOR)?.folderAccess ?? {};
  expect(Object.keys(folders)).toHaveLength(4);
});

test("самоблокировка: свои роли менять нельзя, встроенную роль — тоже", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "root");
  await expect(page.getByRole("switch", { name: "Включён" })).toBeDisabled();
  await expect(page.locator("main").getByRole("button", { name: "Снять" })).toHaveCount(0);

  await open(page, "Администратор");
  await expect(page.locator("main")).toContainText("Это встроенная роль");
  await tab(page, "Назначения");
  await expect(page.getByRole("row", { name: /^.*root/ }).getByRole("button", { name: "Снять" })).toHaveCount(0);
  expect((await users(stand.url, "root"))?.roleIds).toHaveLength(1);
});

test("удаление пользователя: ввод числа, отсчёт, отмена", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await openUser(page, "guard3");
  const remove = async () => {
    await page.getByRole("button", { name: "Действия" }).click();
    await page.getByRole("menuitem", { name: "Удалить пользователя" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask.getByRole("button", { name: "Удалить" })).toBeDisabled();
    await ask.getByRole("textbox").fill("1");
    await ask.getByRole("button", { name: "Удалить" }).click();
  };
  await remove();
  await page.getByRole("button", { name: "Отменить" }).click();
  await noDraft(page);
  await remove();
  await skipCountdown(page);
  await expect(page.getByText("Черновик: 1 изменение")).toBeVisible();
  expect(await users(stand.url, "guard3")).toBeDefined();
  await apply(page);
  await expect.poll(() => users(stand.url, "guard3")).toBeUndefined();
});

test("новая роль: основа, права, кому — и одно «Применить»", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page);
  await page.getByRole("button", { name: "Роль", exact: true }).click();
  const wizard = page.getByRole("dialog");
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Имя роли").fill("Оператор");
  await expect(wizard.getByRole("button", { name: "Далее" })).toBeDisabled();
  await wizard.getByLabel("Имя роли").fill("Дежурный");
  await wizard.getByLabel("На основе").selectOption(`role:${OPERATOR}`);
  await next();
  await expect(wizard).toContainText("Ещё 3 папки и 4 исключения из роли «Оператор»");
  await next();
  await wizard.getByRole("button", { name: "Назначить тем же" }).click();
  await next();
  await wizard.getByRole("button", { name: "В черновик" }).click();
  await expect(page.locator("main h1")).toContainText("Роль «Дежурный»");
  await apply(page);
  await noDraft(page);
  expect((await roles(stand.url)).map((r) => r.name)).toContain("Дежурный");
});

test("пароль: слабый не пройдёт, сильный — без значения в плане", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await page.getByRole("button", { name: "Действия" }).click();
  await page.getByRole("menuitem", { name: /пароль/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Пароль", { exact: true }).fill("123");
  await dialog.getByRole("button", { name: "В черновик" }).click();
  await expect(dialog).toContainText("Пароль не соответствует политике паролей");
  await dialog.getByLabel("Пароль", { exact: true }).fill("Strong12345");
  await dialog.getByLabel("Пароль ещё раз").fill("Strong12345");
  await dialog.getByRole("button", { name: "В черновик" }).click();
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(dialog).not.toContainText("Strong12345");
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  await noDraft(page);
  expect((await users(stand.url, "guard3"))?.hasPassword).toBe(true);
});

test("повышение до администратора: отказ сервера оставляет черновик", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await page.getByRole("button", { name: "Изменить роли…" }).click();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /^Администратор/ })
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^В черновик/ })
    .click();
  await expect(page.getByText("Сначала изменить пароль", { exact: false }).first()).toBeVisible();
  const answer = page.waitForResponse((r) => r.url().endsWith("/access/apply"));
  await (await planApply(page)).click();
  expect((await answer).status()).toBe(409);
  await expect(page.getByText("Черновик: 1 изменение")).toBeVisible();
  expect((await users(stand.url, "guard3"))?.roleIds).toHaveLength(1);
});

test("план: «Применить» ждёт последствий; не прочитались — применить можно", async ({ page, openApp, stand }) => {
  let answer: "ждать" | "отдать" | "отказать" = "ждать";
  await page.route(
    (url) => url.pathname === "/units" && url.search === "?limit=1000",
    async (route) => {
      await expect.poll(() => answer).not.toBe("ждать");
      if (answer === "отдать") await route.continue();
      else await route.fulfill({ status: 500, contentType: "application/problem+json", body: "{}" });
    },
  );
  const plan = page.getByRole("dialog");
  const edit = async (email: string) => {
    await openUser(page, "guard3");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("E-mail").press("Enter");
    await expect(await planApply(page)).toBeDisabled();
    await expect(plan).toContainText("Загрузка…");
  };
  await openApp();
  await edit("first@example.com");
  answer = "отказать";
  await expect(plan).toContainText("Не удалось прочитать объекты");
  answer = "отдать";
  await plan.getByRole("button", { name: "Повторить" }).click();
  await expect(plan).toContainText("Изменения не затрагивают вход пользователей");
  await clickApply(plan.getByRole("button", { name: "Применить", exact: true }));
  expect((await users(stand.url, "guard3"))?.email).toBe("first@example.com");

  answer = "ждать";
  await openApp();
  await edit("second@example.com");
  answer = "отказать";
  await clickApply(plan.getByRole("button", { name: "Применить", exact: true }));
  expect((await users(stand.url, "guard3"))?.email).toBe("second@example.com");
});

test("ключ доступа: секрет один раз, отзыв", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await openUser(page, "guard1");
  await tab(page, "Ключи доступа");
  await page.getByLabel("Имя ключа").fill("Плеер");
  await page.getByRole("button", { name: "Выпустить ключ" }).click();
  const secret = page.getByRole("dialog");
  await expect(secret).toContainText("rtsps://key-");
  await secret.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Плеер" })).toBeVisible();
  await page.getByRole("button", { name: "Отозвать ключ «Плеер»" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Отозвать" }).click();
  await skipCountdown(page);
  await expect(page.getByRole("row").filter({ hasText: "Плеер" })).toHaveCount(0);
  const keys = async () =>
    ((await (await fetch(`${stand.url}/access/keys?limit=100`)).json()) as { items: { name: string }[] }).items;
  await expect.poll(async () => (await keys()).some((k) => k.name === "Плеер")).toBe(false);
});

test("импорт CSV: ошибочные строки не идут в черновик", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Пользователи");
  await page.getByRole("button", { name: "Импорт CSV" }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("textbox").fill("login;name;roles\nnew1;Новый;Охрана\nolga;Ольга;\nbad;x;Нет такой");
  await wizard.getByRole("button", { name: "Проверить" }).click();
  await expect(wizard).toContainText("Неизвестная роль «Нет такой»");
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "В черновик (1+0)" }).click();
  await expect(page.getByText("Черновик: 2 изменения")).toBeVisible();
});

test("итоговый доступ: исключение своей роли не забирает право другой", async ({ page, openApp }) => {
  await openApp();
  await openUser(page, "olga");
  await tab(page, "Итоговый доступ");
  await page.getByPlaceholder("Проверить объект").fill("Главный вход");
  const row = page
    .getByRole("row")
    .filter({ hasText: /Главный вход/ })
    .first();
  await expect(row).toContainText("Просмотр и архив");
  await row.getByRole("button", { name: "Почему так" }).click();
  await expect(page.locator(".acc-why")).toContainText("Охрана");
  await expect(page.locator(".acc-why")).toContainText("Оператор");
});

test("каталог: синхронизация", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Каталоги");
  await page.getByRole("button", { name: "corp.local" }).click();
  await page.getByRole("button", { name: "Синхронизировать сейчас" }).click();
  await expect(page.getByText("Синхронизация corp.local завершена")).toBeVisible({ timeout: 15_000 });
});

/** Другой администратор меняет пользователя мимо этой страницы. */
const otherEdits = async (url: string, login: string, patch: object) => {
  const { version } = (await (await fetch(`${url}/access`)).json()) as { version: string };
  const user = await users(url, login);
  const value: Record<string, unknown> = { ...user, ...patch };
  for (const key of ["hasPassword", "passwordByAdmin", "lockedUntil", "loginInvalid"])
    Reflect.deleteProperty(value, key);
  const res = await fetch(`${url}/access/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version,
      changes: [{ kind: "user", id: user?.id, op: "set", value }],
      history: [],
      cellHistory: [],
    }),
  });
  expect(res.status, await res.text()).toBe(200);
};

test("чужая правка: то же поле — консоль предупреждает, другое — сохраняется", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await page.getByLabel("Имя", { exact: true }).fill("Моё имя");
  await page.getByLabel("Имя", { exact: true }).press("Enter");
  await otherEdits(stand.url, "guard3", { name: "Чужое имя", email: "other@example.com" });
  await expect(page.getByText("другой пользователь изменил то же самое")).toBeVisible();
  await expect(page.getByLabel("E-mail")).toHaveValue("other@example.com");
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Моё имя");
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(page.getByRole("dialog")).toContainText("Моё имя");
  await page.getByRole("dialog").getByRole("button", { name: "Применить", exact: true }).click();
  await noDraft(page);
  expect(await users(stand.url, "guard3")).toMatchObject({ name: "Моё имя", email: "other@example.com" });
});

test("другой сделал то же самое: черновика больше нет, и он не возвращается", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await page.getByLabel("E-mail").fill("same@example.com");
  await page.getByLabel("E-mail").press("Enter");
  await otherEdits(stand.url, "guard3", { email: "same@example.com" });
  await noDraft(page);
  await otherEdits(stand.url, "guard3", { email: "next@example.com" });
  await expect(page.getByLabel("E-mail")).toHaveValue("next@example.com");
  await noDraft(page);
});

test("правка, сделанная во время «Применить», остаётся в черновике", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await page.getByLabel("E-mail").fill("first@example.com");
  await page.getByLabel("E-mail").press("Enter");
  let held = true;
  await page.route("**/access/apply", async (route) => {
    await expect.poll(() => held).toBe(false);
    await route.continue();
  });
  await (await planApply(page)).click();
  await page.getByRole("dialog").locator(".cfoot").getByRole("button", { name: "Закрыть" }).click();
  await page.getByLabel("Имя", { exact: true }).fill("Позже");
  await page.getByLabel("Имя", { exact: true }).press("Enter");
  held = false;
  await expect.poll(async () => (await users(stand.url, "guard3"))?.email).toBe("first@example.com");
  await expect(page.getByText("Изменения применены")).toBeVisible();
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Позже");
  await expect(page.getByText("Черновик: 1 изменение")).toBeVisible();
});

test("мастер закрыли: введённое ждёт, кроме пароля", async ({ page, openApp }) => {
  await openApp();
  await open(page);
  const start = () => page.getByRole("button", { name: "Пользователь", exact: true }).click();
  await start();
  const wizard = page.getByRole("dialog");
  await wizard.getByLabel("Логин").fill("tester");
  await wizard.getByLabel("Пароль", { exact: true }).fill("Strong12345");
  await wizard.getByLabel("Пароль ещё раз").fill("Strong12345");
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("checkbox", { name: /^Оператор/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "Закрыть", exact: true }).click();
  await expect(wizard).toHaveCount(0);
  // Свёрнутый мастер ждёт внизу экрана в любом разделе, и после перезагрузки. Без пароля дальше первого шага не пройти
  await expect(page.locator(".dc-dock")).toContainText("Шаг 1 из 3: Учётная запись · tester");
  await page.reload();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(wizard.getByText("Консоль не хранит введённый пароль. Ввести его ещё раз")).toBeVisible();
  await expect(wizard.getByRole("button", { name: "Далее" })).toBeDisabled();
  await expect(wizard.getByLabel("Логин")).toHaveValue("tester");
  await expect(wizard.getByLabel("Пароль", { exact: true })).toHaveValue("");
  await expect(wizard.getByLabel("Пароль ещё раз")).toHaveValue("");
  // Ввели пароль — полоса на месте: поля под рукой не сдвигаются
  await wizard.getByLabel("Пароль", { exact: true }).fill("Strong12345");
  await expect(wizard.getByText("Консоль не хранит введённый пароль. Ввести его ещё раз")).toBeVisible();
  await wizard.getByRole("button", { name: "Отмена" }).click();
  await expect(page.getByText("Отменить создание?")).toBeVisible();
  await page.getByRole("button", { name: "Не создавать" }).click();
  await expect(wizard).toHaveCount(0);
  await open(page);
  await start();
  await expect(wizard.getByLabel("Логин")).toHaveValue("User1");
});

test("исключения роли: кого и чего лишает понижение, «Убрать» возвращает", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Охрана");
  await tab(page, "Исключения");
  await page.getByRole("button", { name: /^Все объекты/ }).click();
  await page.getByPlaceholder("Поиск: объект, тип или сервер").fill("Главный вход");
  await page.getByLabel(/^Исключение для «Главный вход»: камеры$/i).selectOption({ label: "Нет доступа" });
  await expect(page.getByText(/^Снимает права у/)).toHaveAttribute("title", /guard1: .+ → Нет доступа/);
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("checkbox", { name: "Выбрать объект «Главный вход»", exact: true }) })
    .getByRole("button", { name: "Убрать", exact: true })
    .click();
  await noDraft(page);
});

test("сравнение ролей: только различия", async ({ page, openApp }) => {
  await openApp();
  await open(page);
  await page.getByRole("button", { name: "Сравнить роли" }).click();
  await page.getByLabel("Первая роль").selectOption({ label: "Оператор" });
  await page.getByLabel("Вторая роль").selectOption({ label: "Охрана" });
  const rows = page.locator(".acc-cmp tbody tr:not(.acc-cmp-sec)");
  const diffs = page.locator(".acc-cmp tbody tr.diff");
  // Исключения на объекты дочитываются последними: до них различий меньше
  await expect(page.locator(".acc-cmp-sec").filter({ hasText: "На объекты" })).toBeVisible();
  const n = await diffs.count();
  await expect(rows).toHaveCount(n);
  await page.getByLabel(/Только различия/).uncheck();
  await expect(diffs).toHaveCount(n);
  expect(await rows.count()).toBeGreaterThan(n);
});

test("назначения роли: добавить и снять", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Оператор");
  await tab(page, "Назначения");
  await page.getByRole("button", { name: "Добавить пользователей…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").or(dialog.getByRole("searchbox")).first().fill("guard3");
  await dialog.getByRole("checkbox", { name: /^guard3/ }).check();
  await dialog.getByRole("button", { name: /^В черновик/ }).click();
  await apply(page);
  await noDraft(page);
  expect((await users(stand.url, "guard3"))?.roleIds).toContain(OPERATOR);
  await page.getByPlaceholder("Поиск по логину").fill("guard3");
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: "guard3", exact: true }) })
    .getByRole("button", { name: "Снять" })
    .click();
  await apply(page);
  await noDraft(page);
  expect((await users(stand.url, "guard3"))?.roleIds).not.toContain(OPERATOR);
});

test("группа из выбранных пользователей: состав и роль", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Пользователи");
  await page.getByPlaceholder("Поиск по логину").fill("guard3");
  await page.getByRole("checkbox", { name: /guard3$/ }).check();
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "В группу…" }).click();
  await page.getByRole("menuitem", { name: "Новая группа пользователей" }).click();
  await page.getByRole("dialog").getByLabel("Название").fill("Патруль");
  await page.getByRole("dialog").getByRole("button", { name: "В черновик" }).click();
  await page.getByLabel("Добавить роль…").selectOption({ label: "Оператор" });
  await apply(page);
  await noDraft(page);
  const { items } = (await (await fetch(`${stand.url}/access/groups?limit=1000`)).json()) as {
    items: { name: string; roleIds: string[]; memberIds: string[] }[];
  };
  const made = items.find((g) => g.name === "Патруль");
  expect(made?.roleIds).toEqual([OPERATOR]);
  expect(made?.memberIds).toEqual([(await users(stand.url, "guard3"))?.id]);
});

const groups = async (url: string) =>
  ((await (await fetch(`${url}/access/groups?limit=1000`)).json()) as { items: { id: string; name: string }[] }).items;
/** Окно удаления: число, «Удалить», отсчёт. */
const remove = async (page: Page) => {
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await skipCountdown(page);
};

test("группы: список, новое имя, удаление", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await open(page, "Группы");
  const main = page.getByRole("main");
  const all = await groups(stand.url);
  for (const { name } of all) await expect(main.getByRole("button", { name, exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Подрядчики", exact: true }).click();
  const act = async (name: string) => {
    await page.getByRole("button", { name: "Действия" }).click();
    await page.getByRole("menuitem", { name }).click();
  };
  await act("Переименовать");
  await page.getByRole("dialog").getByLabel("Название").fill("Монтажники");
  await page.getByRole("dialog").getByRole("button", { name: "В черновик" }).click();
  await apply(page);
  await noDraft(page);
  const { id } = all.find((g) => g.name === "Подрядчики") ?? {};
  expect((await groups(stand.url)).find((g) => g.id === id)?.name).toBe("Монтажники");
  await act("Удалить группу");
  await remove(page);
  await apply(page);
  await expect.poll(async () => (await groups(stand.url)).some((g) => g.id === id)).toBe(false);
});

test("«Проверка»: снять истёкшую роль, удалить пустые группу и роль", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await open(page);
  await tab(page, "Проверка");
  const row = (text: string) => page.locator(".acc-issue").filter({ hasText: text });
  const [late, group, role] = [row("installer2: срок роли"), row("Группа «Стажёры»"), row("Роль «Диспетчер (старая)»")];
  const had = (await users(stand.url, "installer2"))?.roleIds.length ?? 0;
  await late.getByRole("button", { name: "Снять роль" }).click();
  await expect(late).toContainText("решено в черновике");
  await group.getByRole("button", { name: "Удалить" }).click();
  await remove(page);
  await role.getByRole("button", { name: "Удалить" }).click();
  await remove(page);
  await expect(page.getByText("Черновик: 3 изменения")).toBeVisible();
  await apply(page);
  for (const x of [late, group, role]) await expect(x).toHaveCount(0);
  expect((await users(stand.url, "installer2"))?.roleIds).toHaveLength(had - 1);
  expect((await groups(stand.url)).some((g) => g.name === "Стажёры")).toBe(false);
  expect((await roles(stand.url)).some((r) => r.name === "Диспетчер (старая)")).toBe(false);
});

test("«Проверка»: исправленное зачёркнуто, пока его не применили", async ({ page, openApp }) => {
  await openApp();
  await open(page);
  await tab(page, "Проверка");
  const fix = page
    .locator(".acc-issue")
    .filter({ has: page.getByRole("button", { name: "Выключить", exact: true }) })
    .first();
  const text = await fix.locator(".lk").innerText();
  await fix.getByRole("button", { name: "Выключить", exact: true }).click();
  const row = page.locator(".acc-issue").filter({ hasText: text });
  await expect(row).toContainText("решено в черновике");
  await expect(page.getByText("Черновик: 1 изменение")).toBeVisible();
  await apply(page);
  await expect(row).toHaveCount(0);
});

test("новая роль: в «Проверке» папка с одинаковым именем — с доменом", async ({ page, openApp }) => {
  await openApp();
  await open(page);
  await page.getByRole("button", { name: "Роль", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя роли").fill("Охрана входов");
  await dialog.getByRole("button", { name: "Далее" }).click();
  // «Входные группы» есть в доменах 1 и 2, «Ночной обход» — одна
  await dialog.getByLabel("Входные группы").first().selectOption({ label: "Просмотр и архив" });
  await dialog.getByLabel("Ночной обход").selectOption({ label: "Просмотр и архив" });
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog).toContainText("«Входные группы · Домен 1» — просмотр и архив");
  await expect(dialog).toContainText("«Ночной обход» — просмотр и архив");
});

test("«Назначения» роли: кнопка «Снять» не уходит за край карточки", async ({ page, openApp }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp();
  await open(page, "Оператор");
  await tab(page, "Назначения");
  const take = page.locator("main").getByRole("button", { name: "Снять", exact: true }).first();
  await expect(take).toBeVisible();
  const right = (box: { x: number; width: number } | null) => (box ? box.x + box.width : Infinity);
  const bar = page.getByRole("toolbar", { name: "Действия над выбранными" });
  expect(right(await take.boundingBox())).toBeLessThanOrEqual(right(await bar.boundingBox()) + 16);
});
