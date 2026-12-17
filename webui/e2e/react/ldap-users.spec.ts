import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface User {
  id: string;
  login: string;
  name: string;
  catalogId: string | null;
  ldapLink?: { login: string; dn: string };
  roleIds: string[];
  hasPassword?: boolean;
}
interface Catalog {
  id: string;
  status: string;
  schedule: { enabled?: boolean; periodMinutes?: number | null; serverId?: string | null; every: string };
  lastResult?: { outcome: string; added: number; removed: number };
}
interface Stand {
  url: string;
}
const get = async <T>(url: string) => (await (await fetch(url)).json()) as T;
async function pages<T>(url: string): Promise<T[]> {
  const all: T[] = [];
  for (let cursor: string | null | undefined = ""; cursor !== null && cursor !== undefined;) {
    const page: { items: T[]; nextCursor?: string | null } = await get(
      `${url}?limit=200${cursor && `&cursor=${encodeURIComponent(cursor)}`}`,
    );
    all.push(...page.items);
    cursor = page.nextCursor;
  }
  return all;
}
const users = (stand: Stand) => pages<User>(`${stand.url}/access/users`);
const user = async (stand: Stand, login: string) => (await users(stand)).find((u) => u.login === login);
const corp = async (stand: Stand) => (await get<{ catalogs: Catalog[] }>(`${stand.url}/access`)).catalogs[0];

const openRights = (page: Page) => page.getByRole("tab", { name: "Права", exact: true }).click();
const inTree = (page: Page, text: string) =>
  page.locator("#tree").getByRole("treeitem").filter({ hasText: text }).first().click();
const openTab = async (page: Page, tab: string) => {
  await openRights(page);
  await inTree(page, "Каталоги");
  await page.locator("main").getByRole("button", { name: "corp.local" }).click();
  await page.locator("main").getByRole("tab", { name: tab }).click();
};
const openUser = async (page: Page, login: string) => {
  await openRights(page);
  await inTree(page, "Пользователи");
  const main = page.locator("main");
  await main.getByPlaceholder(/Поиск по логину/).fill(login);
  await main.getByRole("button", { name: login, exact: true }).first().click();
};
const toDraft = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "В черновик" }).click();
/** Открыть план, проверить строки и применить. */
const apply = async (page: Page, ...lines: (string | RegExp)[]) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  const plan = page.getByRole("dialog");
  for (const line of lines) await expect(plan).toContainText(line);
  await plan.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(plan).toBeHidden();
};

test("F312: люди каталога — поиск, фильтр «В системе», дочитывание, занятый логин", async ({ page, openApp }) => {
  await openApp();
  await openTab(page, "Пользователи");
  const main = page.locator("main");
  await expect(main).toContainText("Загружено: 100 из 169");
  await expect(main.getByRole("row").filter({ hasText: "commissioning" })).toContainText("логин занят");
  await main.getByRole("button", { name: "Прочитать ещё" }).click();
  await expect(main).toContainText("Загружено: 169");
  await main.getByLabel("В системе").selectOption({ label: "Нет в системе" });
  await main.getByPlaceholder("Логин, имя или DN").fill("op.");
  await expect(main.locator("tbody tr")).toHaveCount(3);
  await main.getByPlaceholder("Логин, имя или DN").fill("zzz");
  await expect(main).toContainText("Нет пользователей, которые подходят");
});

test("F304: локального связывают с записью каталога, роли остаются; затем отвязывают с новым паролем", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const before = await user(stand, "auditor");
  await openUser(page, "auditor");
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  await main.getByRole("button", { name: "Связать с LDAP…" }).click();
  await expect(dialog.getByRole("button", { name: "В черновик" })).toBeDisabled();
  await dialog.getByPlaceholder("Логин, имя или DN").fill("ivan");
  await expect(dialog.getByRole("radio", { name: "ivan", exact: true })).toBeDisabled();
  await dialog.getByPlaceholder("Логин, имя или DN").fill("fin.smirnov");
  await dialog.getByRole("radio", { name: "fin.smirnov" }).check();
  await expect(dialog).toContainText("Роли после связи, вместе с ролями групп каталога: «Аудитор»");
  await dialog.getByText("Заменить ролями каталога").click();
  await expect(dialog).toContainText("ролей не останется");
  await dialog.getByText("Оставить личные роли").click();
  await toDraft(page);
  await expect(main.getByLabel("Логин LDAP")).toHaveValue("fin.smirnov");
  await apply(
    page,
    "Связать auditor с записью fin.smirnov каталога corp.local",
    "Пользователь войдёт только с новыми данными: auditor",
  );
  await expect(main.getByLabel("E-mail")).toBeEditable();
  await expect
    .poll(async () => (await user(stand, "auditor"))?.ldapLink)
    .toEqual({ login: "fin.smirnov", dn: "CN=Олег Смирнов,OU=Finance,DC=corp,DC=local" });
  const linked = await user(stand, "auditor");
  expect([linked?.roleIds, linked?.hasPassword]).toEqual([before?.roleIds, false]);

  await main.getByRole("button", { name: "Отвязать…" }).click();
  await dialog.getByLabel("Пароль", { exact: true }).fill("Qwerty-169-new");
  await dialog.getByLabel("Пароль ещё раз").fill("Qwerty-169-new");
  await toDraft(page);
  await apply(page, "Отвязать auditor от каталога corp.local");
  await expect.poll(async () => (await user(stand, "auditor"))?.catalogId).toBeNull();
  const free = await user(stand, "auditor");
  expect([free?.ldapLink, free?.hasPassword]).toEqual([undefined, true]);
});

test("F304: связь из черновика отменяют — черновик пуст; свою и встроенную связь менять нельзя", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openUser(page, "auditor");
  const main = page.locator("main");
  await main.getByRole("button", { name: "Связать с LDAP…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Логин, имя или DN").fill("fin.smirnov");
  await dialog.getByRole("radio", { name: "fin.smirnov" }).check();
  await toDraft(page);
  await main.getByRole("button", { name: "Отменить связь" }).click();
  await expect(page.getByRole("button", { name: "Применить…" })).toBeHidden();
  await openUser(page, "root");
  await expect(main.getByRole("button", { name: "Связать с LDAP…" })).toBeDisabled();
});

test("F304: нового пользователя заводят из каталога", async ({ page, openApp, stand }) => {
  await openApp();
  await openRights(page);
  await page.getByRole("button", { name: "Пользователь", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Из каталога LDAP" }).click();
  await expect(dialog).toContainText("Выбрать учётную запись в каталоге");
  await dialog.getByPlaceholder("Логин, имя или DN").fill("op.gusev");
  await dialog.getByRole("radio", { name: "op.gusev" }).check();
  await dialog.getByLabel("Логин в системе").fill("gusev");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.locator("label").filter({ hasText: "Охрана" }).first().click();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog).toContainText("каталог corp.local, логин op.gusev");
  await toDraft(page);
  await apply(page, "Создать пользователя gusev");
  await expect.poll(async () => (await user(stand, "gusev"))?.ldapLink?.login).toBe("op.gusev");
  expect((await user(stand, "gusev"))?.hasPassword).toBe(false);
});

test("F314: промежуток, сервер синхронизации и выключенное расписание доходят до сервера", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openTab(page, "Расписание");
  const main = page.locator("main");
  await main.getByLabel("Как часто").selectOption({ label: "Через промежуток" });
  await main.getByLabel("Часы").fill("0");
  await main.getByLabel("Минуты").fill("5");
  await main.getByLabel("Минуты").press("Enter");
  await expect(page.getByText("Консоль вернула прежнее значение")).toBeVisible();
  await expect(main.getByLabel("Часы")).toHaveValue("1");
  // Tab в соседнее поле уже записывает промежуток
  await main.getByLabel("Часы").fill("2");
  await main.getByLabel("Часы").press("Tab");
  await expect(main).toContainText("с промежутком 2 ч");
  await main.getByLabel("Часы").fill("1");
  await main.getByLabel("Минуты").fill("30");
  await main.getByLabel("Минуты").press("Enter");
  await expect(main).toContainText("с промежутком 1 ч 30 мин");
  await main.getByLabel("Сервер синхронизации").selectOption({ index: 1 });
  await apply(page, "1 ч 30 мин", "синхронизирует сервер");
  await expect.poll(async () => (await corp(stand))?.schedule.periodMinutes).toBe(90);
  expect((await corp(stand))?.schedule.serverId).toBeTruthy();

  await main.getByRole("switch", { name: "Автоматическая синхронизация" }).click();
  await expect(main).toContainText("Каталог синхронизируют вручную");
  await apply(page, "выключено");
  await expect.poll(async () => (await corp(stand))?.schedule.enabled).toBe(false);

  await main.getByLabel("Как часто").selectOption({ label: "Каждый день" });
  await main.getByRole("switch", { name: "Автоматическая синхронизация" }).click();
  await apply(page);
  await expect.poll(async () => (await corp(stand))?.schedule.periodMinutes ?? null).toBeNull();
});

test("F337, F329: все каталоги синхронизируют и останавливают; итог называет добавленных и удалённых", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openRights(page);
  await inTree(page, "Каталоги");
  const main = page.locator("main");
  await main.getByRole("button", { name: "Синхронизировать все" }).click();
  await main.getByRole("button", { name: "Остановить все" }).click();
  await expect(page.getByText("остановлена, изменений нет")).toBeVisible();
  expect((await corp(stand))?.lastResult?.outcome).toBe("stopped");
  expect(await user(stand, "s12.op5")).toBeTruthy();

  await main.getByRole("button", { name: "Синхронизировать все" }).click();
  await expect(page.getByText("добавлено 3, удалено 2, пропущено 1").first()).toBeVisible();
  await page.getByRole("button", { name: "Показать", exact: true }).last().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("row").filter({ hasText: "s12.op5" })).toContainText("Удалён");
  await expect(dialog.getByRole("row").filter({ hasText: "commissioning" })).toContainText("Пропущен");
  await dialog.getByRole("button", { name: "Закрыть" }).last().click();
  expect(await user(stand, "s12.op5")).toBeUndefined();
  expect(await user(stand, "op.gusev")).toBeTruthy();
});

test("F315: роль синхронизируют с каталогом — добавляют отмеченных, исчезнувших удаляют с вводом числа", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openRights(page);
  await inTree(page, "Аудитор");
  await page.locator("main").getByRole("button", { name: "Синхронизировать с LDAP…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Нет в каталоге: 2");
  await dialog.getByRole("checkbox", { name: /Все найденные/ }).uncheck();
  await dialog.getByRole("checkbox", { name: "fin.smirnov" }).check();
  await toDraft(page);
  await dialog.getByRole("textbox").fill("2");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByText("Удаление пользователей добавлено в черновик: 2")).toBeVisible({ timeout: 20_000 });
  await apply(page, "fin.smirnov", "Удалить пользователя s12.op5", "Обновить связь с каталогом corp.local у 124");
  await expect.poll(() => user(stand, "s12.op5")).toBeUndefined();
  const made = await user(stand, "fin.smirnov");
  expect(made?.roleIds).toEqual((await user(stand, "auditor"))?.roleIds);
  expect((await user(stand, "ivan"))?.ldapLink?.login).toBe("ivan");
  expect(await user(stand, "fin.kuznetsov")).toBeUndefined();
});

test("F315: каталог не ответил — роль и пользователи не меняются", async ({ page, openApp }) => {
  await openApp();
  await page.route(/\/access\/catalogs\/[^/]+\/users/, (route) =>
    route.fulfill({ json: { items: [], errors: [{ source: "users", reason: "timeout" }] } }),
  );
  await openRights(page);
  await inTree(page, "Аудитор");
  await page.locator("main").getByRole("button", { name: "Синхронизировать с LDAP…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("каталог не ответил вовремя");
  await expect(dialog).toContainText("Консоль не меняет пользователей");
  await expect(dialog.getByRole("button", { name: "В черновик" })).toBeDisabled();
});

const actAs = async (stand: Stand, login: string) => {
  const res = await fetch(`${stand.url}/test/act-as`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login }),
  });
  if (!res.ok) throw new Error(`act-as ${login}: ${res.status}`);
};

/** Роль «Охрана» получает функции — их раздел виден и не администратору. */
async function giveGuard(url: string, feat: readonly string[], ur = "NO") {
  const { version, roles } = (await (await fetch(`${url}/access`)).json()) as {
    version: string;
    roles: { id: string; name: string; global: { feat: string[] }; spread?: unknown }[];
  };
  const row = roles.find((r) => r.name === "Охрана");
  if (!row) throw new Error("нет роли «Охрана»");
  const value = { ...row, global: { ...row.global, ur, feat: [...row.global.feat, ...feat] } };
  delete value.spread;
  const res = await fetch(`${url}/access/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version,
      changes: [{ kind: "role", id: row.id, op: "set", value }],
      history: [],
      cellHistory: [],
    }),
  });
  if (!res.ok) throw new Error(`права роли: ${res.status} ${await res.text()}`);
}
const openRole = async (page: Page, name: string) => {
  await openRights(page);
  await inTree(page, name);
  await page.locator("main").getByRole("button", { name: "Синхронизировать с LDAP…" }).click();
};

test("система без accessCatalogUsers: полей и вкладки нет, людей каталога консоль не запрашивает", async ({
  page,
  openApp,
}) => {
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { capabilities: { features: string[] } };
    body.capabilities.features = body.capabilities.features.filter((f) => f !== "accessCatalogUsers");
    await route.fulfill({ response: res, json: body });
  });
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/access\/catalogs\/[^/]+\/(users|sync\/stop)/.test(r.url())) asked.push(r.url());
  });
  await openApp();
  const main = page.locator("main");
  await openTab(page, "Расписание");
  await expect(main.getByLabel("Как часто")).toBeVisible();
  await expect(main.getByRole("tab", { name: "Пользователи" })).toHaveCount(0);
  await expect(main.getByRole("switch", { name: "Автоматическая синхронизация" })).toHaveCount(0);
  await expect(main.getByLabel("Сервер синхронизации")).toHaveCount(0);
  await openUser(page, "petr");
  await expect(main.getByLabel("Логин", { exact: true })).toHaveValue("petr");
  await expect(main.getByLabel("Логин LDAP")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Отвязать…" })).toHaveCount(0);
  await inTree(page, "Аудитор");
  await expect(main.getByRole("button", { name: "Сравнить роли" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Синхронизировать с LDAP…" })).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("не администратор связь не меняет и каталог с ролью не синхронизирует", async ({ page, openApp, stand }) => {
  await openApp();
  // Управляет пользователями, но не администратор
  await giveGuard(stand.url, ["USERS_RIGHTS_SETUP"], "ALL");
  await actAs(stand, "olga");
  await page.reload();
  await openUser(page, "petr");
  const main = page.locator("main");
  await expect(main.getByRole("button", { name: "Отвязать…" })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Изменить связь…" })).toBeDisabled();
  await inTree(page, "Аудитор");
  await expect(main.getByRole("button", { name: "Синхронизировать с LDAP…" })).toBeDisabled();
});

test("F304: связь переводят на другую запись и заменяют роли; со страницы идут к каталогу", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openUser(page, "petr");
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  await main.getByRole("button", { name: "Изменить связь…" }).click();
  await dialog.getByPlaceholder("Логин, имя или DN").fill("wh.op3");
  await dialog.getByRole("radio", { name: "wh.op3" }).check();
  await dialog.getByText("Заменить ролями каталога").click();
  await toDraft(page);
  await apply(page, "Связать petr с другой записью: wh.op3");
  await expect.poll(async () => (await user(stand, "petr"))?.ldapLink?.login).toBe("wh.op3");
  expect((await user(stand, "petr"))?.roleIds).toEqual([]);
  await main.getByRole("button", { name: "Перейти к каталогу" }).click();
  await expect(main.getByRole("heading", { name: "Каталог corp.local" })).toBeVisible();
});

test("F304: запись успел занять другой — отказ называет запись и пользователя", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "auditor");
  const dialog = page.getByRole("dialog");
  await page.locator("main").getByRole("button", { name: "Связать с LDAP…" }).click();
  await dialog.getByPlaceholder("Логин, имя или DN").fill("fin.smirnov");
  await dialog.getByRole("radio", { name: "fin.smirnov" }).check();
  await toDraft(page);
  const owner = await user(stand, "petr");
  await page.route("**/access/apply", (route) =>
    route.fulfill({
      status: 409,
      contentType: "application/problem+json",
      json: {
        status: 409,
        code: "LOGIN_TAKEN",
        title: "Занято",
        field: "ldapLink",
        params: { value: "fin.smirnov", userId: owner?.id },
      },
    }),
  );
  await page.getByRole("button", { name: "Применить…" }).click();
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(page.getByText("Запись fin.smirnov каталога уже связана с пользователем petr").first()).toBeVisible();
});

test("F312: фильтр по роли; каталог не прочитан — ошибка и повтор", async ({ page, openApp }) => {
  await openApp();
  await openTab(page, "Пользователи");
  const main = page.locator("main");
  await main.getByLabel("Роль", { exact: true }).selectOption({ label: "Администратор" });
  await expect(main.locator("tbody tr")).toHaveCount(1);
  await expect(main.locator("tbody tr")).toContainText("it.chief");
  await page.route(/\/access\/catalogs\/[^/]+\/users/, (route) => route.abort());
  await main.getByPlaceholder("Логин, имя или DN").fill("ivan");
  await expect(main.getByRole("button", { name: "Повторить" })).toBeVisible();
  await page.unroute(/\/access\/catalogs\/[^/]+\/users/);
  await main.getByRole("button", { name: "Повторить" }).click();
  await expect(main.locator(".nt.err")).toHaveCount(0);
});

test("F315: без галочки никого не удаляют; отсчёт отменяют — удаления в черновике нет", async ({ page, openApp }) => {
  await openApp();
  const dialog = page.getByRole("dialog");
  const bar = page.getByRole("button", { name: "Применить…" });
  await openRole(page, "Аудитор");
  await dialog.getByRole("checkbox", { name: /Удалить из системы/ }).uncheck();
  await dialog.getByRole("checkbox", { name: /Все найденные/ }).uncheck();
  await toDraft(page);
  await expect(dialog).toBeHidden();
  await bar.click();
  await expect(dialog).not.toContainText("s12.op5");
  await dialog.getByRole("button", { name: "Закрыть" }).last().click();
  await page.locator("main").getByRole("button", { name: "Синхронизировать с LDAP…" }).click();
  await dialog.getByRole("checkbox", { name: /Все найденные/ }).uncheck();
  await toDraft(page);
  await dialog.getByRole("textbox").fill("2");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  const undo = page.getByRole("button", { name: "Отменить", exact: true });
  await undo.click();
  await expect(undo).toBeHidden();
  await bar.click();
  await expect(dialog).not.toContainText("s12.op5");
});

test("F315: администратор из LDAP — его связь не обновляют, черновик применяется", async ({ page, openApp, stand }) => {
  await openApp();
  await actAs(stand, "it.chief");
  await page.reload();
  const dialog = page.getByRole("dialog");
  await openRole(page, "Аудитор");
  await expect(dialog).toContainText("Обновить связь с каталогом: 123");
  await dialog.getByRole("checkbox", { name: /Все найденные/ }).uncheck();
  await dialog.getByRole("checkbox", { name: /Удалить из системы/ }).uncheck();
  await toDraft(page);
  await apply(page, "Обновить связь с каталогом corp.local у 123");
  await expect.poll(async () => (await user(stand, "ivan"))?.ldapLink?.login).toBe("ivan");
});

test("F337: один каталог останавливают на его странице; каталог занят — консоль говорит почему", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openTab(page, "Группы каталога");
  const main = page.locator("main");
  await main.getByRole("button", { name: "Синхронизировать сейчас" }).click();
  await main.getByRole("button", { name: "Остановить", exact: true }).click();
  await expect(page.getByText("остановлена, изменений нет").first()).toBeVisible();
  expect((await corp(stand))?.lastResult?.outcome).toBe("stopped");
  await page.route(/\/access\/catalogs\/[^/]+\/sync$/, (route) =>
    route.fulfill({
      status: 409,
      contentType: "application/problem+json",
      json: { status: 409, code: "BUSY", title: "Занято" },
    }),
  );
  await main.getByRole("button", { name: "Синхронизировать сейчас" }).click();
  await expect(page.getByText("Каталог corp.local уже синхронизируется")).toBeVisible();
});
