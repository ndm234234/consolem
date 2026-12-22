import type { Page } from "@playwright/test";
import { countdownUntil, expect, skipCountdown, test } from "../stand.ts";

// Группа «Пользователь и пароль» раздела «Права» — D23, D24, F300–F303, F322–F324, F326
test.use({ ui: "new" });

const role = (n: number) => `8000000${n}-0000-4000-8000-000000000000`;
const [ADMIN, OPERATOR, GUARD, AUDITOR] = [role(1), role(3), role(4), role(7)];

interface User {
  id: string;
  login: string;
  name: string;
  roleIds: string[];
  roleUntil: Record<string, string>;
  webSessions: number;
  lockedUntil?: string | null;
  mustChangePassword?: boolean;
}
const users = async (url: string) =>
  ((await (await fetch(`${url}/access/users?limit=1000`)).json()) as { items: User[] }).items;
const user = async (url: string, login: string) => (await users(url)).find((u) => u.login === login);
const send = async (url: string, method: string, body: object, headers = {}) => {
  const answer = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  expect(answer.ok).toBe(true);
};

const section = (page: Page) => page.getByRole("tab", { name: "Права", exact: true }).click();
const node = (page: Page, name: string) => page.getByRole("treeitem").filter({ hasText: name }).first();
const open = async (page: Page, name: string) => {
  await section(page);
  await node(page, name).click();
};
const main = (page: Page) => page.locator("main");
const dialog = (page: Page) => page.getByRole("dialog");
const openUser = async (page: Page, login: string) => {
  await open(page, "Пользователи");
  await page.getByPlaceholder("Поиск по логину").fill(login);
  await page.getByRole("button", { name: login, exact: true }).click();
};
const pick = async (page: Page, ...logins: string[]) => {
  for (const login of logins) {
    await page.getByPlaceholder("Поиск по логину").fill(login);
    await page.getByRole("checkbox", { name: new RegExp(`${login}$`) }).check();
  }
};
const toDraft = (page: Page) =>
  dialog(page)
    .getByRole("button", { name: /^В черновик/ })
    .click();
const apply = async (page: Page) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  await dialog(page).getByRole("button", { name: "Применить", exact: true }).click();
};
/** Правки ушли на сервер. Сначала окно: под открытым кнопку страницы поиск по роли не находит. */
const noDraft = async (page: Page) => {
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
};
const action = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Действия" }).click();
  await page.getByRole("menuitem", { name }).click();
};

test("F300: пользователь из роли — свободный логин, роль отмечена, без роли дальше нельзя", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await open(page, "Оператор");
  await main(page)
    .getByRole("tab", { name: /^Назначения/ })
    .click();
  await main(page).getByRole("button", { name: "Создать пользователя…" }).click();
  const wizard = dialog(page);
  await expect(wizard.getByLabel("Логин")).toHaveValue("User1");
  await wizard.getByRole("button", { name: "Сгенерировать" }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  const operator = wizard.getByRole("checkbox", { name: /^Оператор/ });
  await expect(operator).toBeChecked();
  await operator.uncheck();
  await expect(wizard.getByRole("button", { name: "Далее" })).toBeDisabled();
  await expect(wizard).toContainText("Выбрать хотя бы одну роль");
  await operator.check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "В черновик" }).click();
  await apply(page);
  await noDraft(page);
  expect((await user(stand.url, "User1"))?.roleIds).toEqual([OPERATOR]);
});

test("F302: пароли не совпадают — отказ; «Сменить пароль при следующем входе» доходит до сервера", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openUser(page, "guard3");
  await action(page, "Сменить пароль…");
  const must = dialog(page).getByRole("switch", { name: "Сменить пароль при следующем входе" });
  await expect(must).toBeDisabled();
  await dialog(page).getByLabel("Пароль", { exact: true }).fill("Strong12345");
  await dialog(page).getByLabel("Пароль ещё раз").fill("Strong12346");
  await toDraft(page);
  await expect(dialog(page)).toContainText("Пароли не совпадают");
  await dialog(page).getByLabel("Пароль ещё раз").fill("Strong12345");
  await must.click();
  await toDraft(page);
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(dialog(page)).toContainText(
    "Сменить пароль пользователю guard3. Пользователь сменит его при следующем входе",
  );
  await dialog(page).getByRole("button", { name: "Применить", exact: true }).click();
  await noDraft(page);
  expect((await user(stand.url, "guard3"))?.mustChangePassword).toBe(true);
  await expect(main(page)).toContainText("Пользователь сменит пароль при следующем входе");
});

test("F322: свой пароль — с текущим; неверный текущий сервер не принимает", async ({ page, openApp }) => {
  await openApp();
  await openUser(page, "root");
  const change = async (old: string, password: string) => {
    await action(page, "Сменить пароль…");
    await expect(dialog(page).getByRole("switch")).toHaveCount(0);
    await dialog(page).getByLabel("Текущий пароль").fill(old);
    await dialog(page).getByLabel("Пароль", { exact: true }).fill(password);
    await dialog(page).getByLabel("Пароль ещё раз").fill(password);
    await toDraft(page);
    await apply(page);
  };
  // Первый пароль стенд не знает и принимает любой
  await change("first-any", "Strong12345");
  await noDraft(page);
  await change("not-this", "Strong12346");
  await expect(page.getByText("Текущий пароль неверный", { exact: false }).first()).toBeVisible();
});

test("F322: роль запрещает менять свой пароль — пункт меню недоступен и называет роль", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const { version, roles } = (await (await fetch(`${stand.url}/access`)).json()) as {
    version: string;
    roles: { id: string; global: { unr: boolean; feat: string[]; ur: string; restr: object } }[];
  };
  const guard = roles.find((r) => r.id === GUARD);
  if (!guard) throw new Error("Нет роли «Охрана»");
  const { feat } = guard.global;
  const value = {
    ...guard,
    global: {
      ...guard.global,
      ur: "ALL",
      feat: [...new Set([...feat, "WEB_UI_LOGIN", "USERS_RIGHTS_SETUP"])],
      restr: { noPwdChange: true },
    },
  };
  await send(`${stand.url}/access/apply`, "POST", {
    version,
    changes: [{ kind: "role", id: GUARD, op: "set", value }],
    history: [],
    cellHistory: [],
  });
  await send(`${stand.url}/test/act-as`, "POST", { login: "guard1" });
  await page.reload();
  await openUser(page, "guard1");
  await page.getByRole("button", { name: "Действия" }).click();
  const item = page.getByRole("menuitem", { name: "Сменить пароль…" });
  await expect(item).toBeDisabled();
  await expect(item).toHaveAttribute("title", "Роль «Охрана» запрещает менять свой пароль");
});

test("F322: логин меняют на странице пользователя; занятый логин поле не берёт", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  const login = main(page).getByLabel("Логин");
  await login.fill("guard4");
  await expect(main(page)).toContainText("Логин уже занят");
  await login.press("Enter");
  await expect(login).toHaveValue("guard3");
  await noDraft(page);
  await login.fill("guard33");
  await login.press("Enter");
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(dialog(page)).toContainText("Логин пользователя guard3: сменить на guard33");
  await expect(dialog(page)).toContainText("Пользователь войдёт только с новыми данными: guard33");
  await dialog(page).getByRole("button", { name: "Применить", exact: true }).click();
  await noDraft(page);
  expect(await user(stand.url, "guard3")).toBeUndefined();
  expect((await user(stand.url, "guard33"))?.roleIds).toEqual([GUARD]);
  // Логин пользователя LDAP ведёт каталог
  await openUser(page, "olga");
  await expect(main(page).getByRole("textbox", { name: "Логин", exact: true })).not.toBeEditable();
});

test("F326: последняя роль — окно; по умолчанию «Оставить без ролей»", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await main(page).getByRole("button", { name: "Снять", exact: true }).click();
  await expect(dialog(page)).toContainText("У пользователя guard3 не останется ролей");
  await expect(dialog(page).getByRole("radio", { name: "Оставить без ролей" })).toBeChecked();
  await dialog(page).getByRole("button", { name: "Отменить" }).click();
  await noDraft(page);
  await main(page).getByRole("button", { name: "Снять", exact: true }).click();
  await dialog(page).getByRole("radio", { name: "Назначить другую роль" }).check();
  await expect(dialog(page).getByRole("button", { name: "Сменить роль" })).toBeDisabled();
  await dialog(page).getByLabel("Новая роль").selectOption({ label: "Аудитор" });
  await dialog(page).getByRole("button", { name: "Сменить роль" }).click();
  await apply(page);
  await noDraft(page);
  expect((await user(stand.url, "guard3"))?.roleIds).toEqual([AUDITOR]);
});

test("F301: последняя роль — удалить пользователя после числа и отсчёта; получил роль — остаётся", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp();
  const remove = async (login: string) => {
    await openUser(page, login);
    await main(page).getByRole("button", { name: "Снять", exact: true }).click();
    await dialog(page).getByRole("radio", { name: "Удалить пользователя" }).check();
    await expect(dialog(page).getByRole("button", { name: "Удалить" })).toBeDisabled();
    await dialog(page)
      .getByRole("textbox", { name: /число пользователей/ })
      .fill("1");
    await dialog(page).getByRole("button", { name: "Удалить" }).click();
  };
  await remove("guard3");
  await skipCountdown(page);
  await remove("guard4");
  await page.getByRole("button", { name: "Изменить роли…" }).click();
  await dialog(page)
    .getByRole("checkbox", { name: /^Аудитор/ })
    .check();
  await toDraft(page);
  await countdownUntil(page, page.getByText("Консоль не удалила 1 пользователя", { exact: false }));
  await apply(page);
  await noDraft(page);
  expect(await user(stand.url, "guard3")).toBeUndefined();
  expect((await user(stand.url, "guard4"))?.roleIds).toEqual([AUDITOR]);
});

test("F301: встроенного пользователя не удаляют", async ({ page, openApp, stand }) => {
  await openApp();
  // Себя не выбирают: смотреть на root должен другой администратор
  await send(`${stand.url}/test/act-as`, "POST", { login: "admin" });
  await page.reload();
  await open(page, "Пользователи");
  await pick(page, "root");
  const more = main(page).getByRole("button", { name: "Ещё", exact: true });
  const remove = page.getByRole("menuitem", { name: "Удалить…" });
  await more.click();
  await expect(remove).toBeDisabled();
  await expect(remove).toHaveAttribute("title", "Это встроенный пользователь. Консоль не удаляет его");
  await page.keyboard.press("Escape");
  await pick(page, "guard3");
  await more.click();
  await remove.click();
  await expect(dialog(page)).toContainText("Консоль не удалит встроенного пользователя root");
});

test("F303: окно ролей — поиск, отбор, несколько ролей; поиск людей по e-mail; роли числом", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const { version } = (await (await fetch(`${stand.url}/access`)).json()) as { version: string };
  const was = await user(stand.url, "guard3");
  if (!was) throw new Error("Нет guard3");
  await send(`${stand.url}/access/apply`, "POST", {
    version,
    changes: [{ kind: "user", id: was.id, op: "set", value: { ...was, email: "post3@example.com" } }],
    history: [],
    cellHistory: [],
  });
  await page.reload();
  await open(page, "Пользователи");
  await page.getByPlaceholder("Поиск по логину").fill("post3@");
  await expect(page.getByRole("checkbox", { name: /guard3$/ })).toBeVisible();
  await page.getByRole("button", { name: "Столбцы" }).click();
  await dialog(page)
    .getByRole("group", { name: "Роли показывать" })
    .getByRole("button", { name: "Количество" })
    .click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row").filter({ hasText: "guard3" })).toContainText("1 роль");
  await page.getByRole("button", { name: "guard3", exact: true }).click();
  await page.getByRole("button", { name: "Изменить роли…" }).click();
  await dialog(page)
    .getByRole("button", { name: /^Назначенные/ })
    .click();
  await expect(dialog(page).getByRole("checkbox")).toHaveCount(1);
  await dialog(page)
    .getByRole("button", { name: /^Не назначенные/ })
    .click();
  await dialog(page).getByPlaceholder("Поиск по имени роли").fill("опер");
  await dialog(page)
    .getByRole("checkbox", { name: /^Оператор/ })
    .check();
  await dialog(page).getByPlaceholder("Поиск по имени роли").fill("ауд");
  await dialog(page)
    .getByRole("checkbox", { name: /^Аудитор/ })
    .check();
  await toDraft(page);
  await apply(page);
  await noDraft(page);
  expect((await user(stand.url, "guard3"))?.roleIds.sort()).toEqual([OPERATOR, GUARD, AUDITOR]);
});

test("F324: несколько ролей выбранным, смена роли и снятие нескольких", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Пользователи");
  await pick(page, "guard3", "guard4");
  const bar = (name: string) => main(page).getByRole("button", { name, exact: true }).click();
  const more = async (name: string) => {
    await bar("Ещё");
    await page.getByRole("menuitem", { name, exact: true }).click();
  };
  const check = (name: RegExp) => dialog(page).getByRole("checkbox", { name }).check();
  await bar("Назначить роль…");
  await check(/^Оператор/);
  await check(/^Аудитор/);
  await toDraft(page);
  await more("Сменить роль…");
  await dialog(page).getByLabel("С роли").selectOption({ label: "Охрана — у 2 из 2" });
  await dialog(page).getByLabel("На роль").selectOption({ label: "Только просмотр" });
  await toDraft(page);
  await more("Снять роль…");
  await check(/^Оператор/);
  await check(/^Аудитор/);
  await toDraft(page);
  await apply(page);
  await noDraft(page);
  for (const login of ["guard3", "guard4"]) expect((await user(stand.url, login))?.roleIds).toEqual([role(6)]);
});

test("D23: заблокированный пользователь виден в списке, «Разблокировать» снимает блокировку", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await open(page, "Пользователи");
  await main(page).getByRole("button", { name: "Фильтр списка" }).click();
  await main(page)
    .getByRole("button", { name: /^Заблокированы/ })
    .click();
  await expect(page.getByRole("row").filter({ hasText: "guard5" })).toContainText("заблокирован до");
  await page.getByRole("button", { name: "guard5", exact: true }).click();
  await expect(main(page)).toContainText("Сервер заблокировал пользователя после неверных паролей до");
  await main(page).getByRole("button", { name: "Разблокировать" }).click();
  await expect(main(page).getByRole("button", { name: "Разблокировать" })).toHaveCount(0);
  await noDraft(page);
  expect((await user(stand.url, "guard5"))?.lockedUntil).toBeNull();
});

test("D24: требования к логину — в «Безопасности», мастер их называет и не пускает дальше", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const policy = `${stand.url}/access/policy`;
  const etag = (await fetch(policy)).headers.get("ETag") ?? "";
  const rules = { loginMinLength: 8, loginMinDigits: 2, loginNotRoleName: true };
  await send(policy, "PATCH", rules, { "If-Match": etag });
  await open(page, "Пользователи");
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  const wizard = dialog(page);
  await expect(wizard.getByLabel("Логин")).toHaveValue("User0001");
  await wizard.getByRole("button", { name: "Сгенерировать" }).click();
  await wizard.getByLabel("Логин").fill("short1");
  await expect(wizard).toContainText("Не короче 8 знаков");
  await expect(wizard).toContainText("Не меньше 2 цифр");
  await expect(wizard.getByRole("button", { name: "Далее" })).toBeDisabled();
  await wizard.getByLabel("Логин").fill("worker12");
  await expect(wizard.getByRole("button", { name: "Далее" })).toBeEnabled();
});

test("F323: лимит подключений — больше 99", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await expect(main(page)).toContainText("Новый лимит действует после перезапуска сервера");
  const limit = main(page).getByRole("spinbutton").first();
  await limit.fill("5000");
  await limit.press("Enter");
  await apply(page);
  await noDraft(page);
  expect((await user(stand.url, "guard3"))?.webSessions).toBe(5000);
  expect((await user(stand.url, "root"))?.roleIds).toEqual([ADMIN]);
});

/** Другой администратор меняет роли пользователя мимо этой консоли. */
const foreign = async (url: string, login: string, roleIds: string[]) => {
  const { version } = (await (await fetch(`${url}/access`)).json()) as { version: string };
  const was = await user(url, login);
  const changes = [{ kind: "user", id: was?.id, op: "set", value: { ...was, roleIds, roleUntil: {} } }];
  await send(`${url}/access/apply`, "POST", { version, changes, history: [], cellHistory: [] });
};

test("F303: чужая правка ролей при открытом окне остаётся", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard3");
  await main(page).getByRole("button", { name: "Изменить роли…" }).click();
  await foreign(stand.url, "guard3", [GUARD, OPERATOR]);
  await expect(page.locator("main table").filter({ hasText: "Оператор" }).first()).toBeAttached();
  await expect(dialog(page).getByRole("button", { name: "В черновик (0)" })).toBeVisible();
  await dialog(page)
    .getByRole("checkbox", { name: /^Аудитор/ })
    .check();
  await toDraft(page);
  await apply(page);
  await noDraft(page);
  expect((await user(stand.url, "guard3"))?.roleIds.sort()).toEqual([OPERATOR, GUARD, AUDITOR].sort());
});

test("F301: роль появилась после отсчёта, до «Применить» — пользователь остаётся", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await openUser(page, "guard3");
  await main(page).getByRole("button", { name: "Снять", exact: true }).click();
  await dialog(page).getByRole("radio", { name: "Удалить пользователя" }).check();
  await dialog(page).getByLabel("Чтобы подтвердить удаление").fill("1");
  await dialog(page).getByRole("button", { name: "Удалить", exact: true }).click();
  await skipCountdown(page);
  await expect(page.getByRole("button", { name: "Применить…" })).toBeVisible();
  await foreign(stand.url, "guard3", [GUARD, OPERATOR]);
  await expect(page.getByText("Консоль не удалила 1 пользователя")).toBeVisible();
  await apply(page);
  await noDraft(page);
  expect((await user(stand.url, "guard3"))?.roleIds).toEqual([OPERATOR]);
});

test("D24: требования меняют в «Опциях»; отказ сервера называет логин и требование", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await open(page, "Пользователи");
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Сгенерировать" }).click();
  await dialog(page).getByRole("button", { name: "Далее" }).click();
  await dialog(page)
    .getByRole("checkbox", { name: /^Охрана/ })
    .check();
  await dialog(page).getByRole("button", { name: "Далее" }).click();
  await toDraft(page);
  const policy = `${stand.url}/access/policy`;
  const etag = (await fetch(policy)).headers.get("ETag") ?? "";
  await send(policy, "PATCH", { loginMinLength: 8 }, { "If-Match": etag });
  await apply(page);
  // Политика меняет версию прав: первая отправка может застать прежнюю
  const alert = dialog(page).getByRole("alert");
  await expect(async () => {
    if (!(await alert.count())) await dialog(page).getByRole("button", { name: "Применить", exact: true }).click();
    await expect(alert).toContainText("Сервер не принял логин User1: он короче", { timeout: 1000 });
  }).toPass();
  await dialog(page).locator(".cfoot").getByRole("button", { name: "Закрыть" }).click();
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.getByText("Безопасность", { exact: true }).first().click();
  await expect(main(page)).toContainText("Требования к логину");
  await expect(main(page).getByLabel("Длина логина, не меньше").first()).toHaveValue("8");
});

test("F322: после смены своего логина шапка показывает новый", async ({ page, openApp }) => {
  await openApp();
  await openUser(page, "root");
  await main(page).getByLabel("Логин").fill("boss");
  await main(page).getByLabel("Логин").press("Enter");
  await apply(page);
  await noDraft(page);
  await expect(page.getByRole("button", { name: /boss/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^root/ })).toHaveCount(0);
});
