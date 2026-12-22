import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Catalog {
  id: string;
  name: string;
  host: string;
  status: string;
  searchMode?: string;
  filter: string;
  groupFilter?: string;
  loginAttr: string;
  dnAttr?: string;
  rolesForNewUsers?: string[];
}
interface Access {
  catalogs: Catalog[];
  users: { id: string; login: string; catalogId: string | null }[];
  groups: { name: string; roleIds: string[]; source: { dn: string; catalogId: string } | null }[];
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
const read = async ({ url }: Stand): Promise<Access> => ({
  catalogs: (await get<Access>(`${url}/access`)).catalogs,
  users: await pages(`${url}/access/users`),
  groups: await pages(`${url}/access/groups`),
});
const catalog = async (stand: Stand, name: string) => (await read(stand)).catalogs.find((c) => c.name === name);

const openCatalogs = async (page: Page) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.locator("#tree").getByRole("treeitem").filter({ hasText: "Каталоги" }).click();
};
const openTab = async (page: Page, tab: string) => {
  await openCatalogs(page);
  await page.locator("main").getByRole("button", { name: "corp.local" }).click();
  await page.locator("main").getByRole("tab", { name: tab }).click();
};
/** Значение списка по его подписи. */
const pick = async (where: ReturnType<Page["locator"]>, label: string, option: string) => {
  await where.getByLabel(label, { exact: true }).selectOption({ label: option });
};
const openPlan = async (page: Page) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  return page.getByRole("dialog");
};
const apply = async (page: Page) =>
  (await openPlan(page)).getByRole("button", { name: "Применить", exact: true }).click();
const menu = async (page: Page, item: string) => {
  await page.locator("main").getByRole("button", { name: "Действия" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};

test("F309, F310: режим, шаблон и роли новых пользователей доходят до сервера; после них предлагают синхронизацию", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openTab(page, "Подключение");
  const main = page.locator("main");
  await expect(main.getByLabel("Режим поиска")).toHaveValue("groups");
  await expect(main.getByLabel("Фильтр пользователей")).toBeDisabled();
  await expect(main).toContainText("В режиме «Группы» роли даёт подключённая группа");
  await pick(main, "Режим поиска", "Пользователи");
  await expect(main.getByLabel("Фильтр групп")).toBeDisabled();
  await expect(main.getByLabel("Фильтр пользователей")).toBeEnabled();

  // Своё значение шаблон не трогает, обычные — меняет
  await main.getByLabel("Фильтр пользователей").fill("(department=security)");
  await pick(main, "Шаблон", "OpenLDAP");
  await expect(main.getByLabel("Фильтр пользователей")).toHaveValue("(department=security)");
  await expect(main.getByLabel("Атрибут логина")).toHaveValue("uid");
  await expect(main.getByLabel("Атрибут DN")).toHaveValue("entryDN");
  await main.getByLabel("Атрибут DN").fill("myDn");
  await expect(main.getByLabel("Шаблон")).toHaveValue("");

  const roles = main.getByRole("group", { name: "Роли новых пользователей" });
  await expect(main).toContainText("Роли не выбраны: при первом входе система не создаёт пользователя");
  await roles.getByRole("checkbox", { name: /^Администратор/ }).check();
  await expect(main).toContainText("Каждый, кого найдёт каталог, получит права администратора");
  await roles.getByRole("checkbox", { name: /^Администратор/ }).uncheck();
  await roles
    .getByRole("checkbox", { name: /^Оператор/ })
    .first()
    .check();

  const dialog = await openPlan(page);
  await expect(dialog).toContainText("Каталог corp.local: поиск изменён");
  await expect(dialog).toContainText("Каталог corp.local: роли новых пользователей — «Оператор");
  await expect(dialog).not.toContainText("подключение изменено");
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  const offer = page.getByRole("dialog");
  await expect(offer).toContainText("Синхронизировать каталог?");
  const saved = await catalog(stand, "corp.local");
  expect(saved).toMatchObject({ searchMode: "users", filter: "(department=security)", dnAttr: "myDn" });
  expect(saved?.rolesForNewUsers).toHaveLength(1);
  await offer.getByRole("button", { name: "Синхронизировать" }).click();
  await expect(page.getByText("Синхронизация corp.local завершена")).toBeVisible({ timeout: 20_000 });
});

test("F307, F344: новый каталог — имя «LDAP 1», обычный поиск; синхронизацию можно отложить", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openCatalogs(page);
  await page.getByRole("button", { name: "Добавить каталог" }).click();
  const wizard = page.getByRole("dialog");
  await expect(wizard.getByLabel("Название")).toHaveValue("LDAP 1");
  await expect(wizard.getByRole("button", { name: "Проверить подключение" })).toBeDisabled();
  await wizard.getByLabel("Сервер").fill("dc.lab.local");
  await wizard.getByLabel("Учётная запись для чтения").fill("svc@lab.local");
  await wizard.getByLabel("Base DN").fill("DC=lab,DC=local");
  await expect(wizard).toContainText("ввести пароль учётной записи");
  await wizard.getByLabel("Пароль", { exact: true }).fill("Lab-Pass-1");
  await wizard.getByRole("button", { name: "Проверить подключение" }).click();
  await expect(wizard.getByRole("status")).toHaveText("Подключение работает");
  // Другие данные — прежний итог о них ничего не говорит
  await wizard.getByLabel("Пароль", { exact: true }).fill("wrong");
  await expect(wizard.getByRole("status")).toHaveText("");
  await wizard.getByRole("button", { name: "Проверить подключение" }).click();
  await expect(wizard.getByRole("status")).toContainText("Каталог не принял учётную запись или пароль");
  // Неудача не мешает сохранить
  await wizard.getByRole("button", { name: "Далее" }).click();
  await expect(wizard.getByLabel("Шаблон")).toHaveValue("ad");
  await expect(wizard.getByLabel("Фильтр групп")).toHaveValue("(objectClass=group)");
  await wizard.getByRole("button", { name: "Далее" }).click();
  await expect(wizard).toContainText("каждый день в 03:00");
  await wizard.getByRole("button", { name: "В черновик" }).click();
  await apply(page);
  await page.getByRole("dialog").getByRole("button", { name: "Позже" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await catalog(stand, "LDAP 1")).toMatchObject({ searchMode: "groups", status: "never" });
});

test("F307: копия берёт сервер, поиск и расписание, пароль просит заново", async ({ page, openApp, stand }) => {
  await openApp();
  await openTab(page, "Подключение");
  await menu(page, "Копировать каталог");
  const wizard = page.getByRole("dialog");
  await expect(wizard).toContainText("Копия каталога corp.local");
  await expect(wizard).toContainText("Подключённые группы консоль не копирует");
  await expect(wizard.getByLabel("Название")).toHaveValue("LDAP 1");
  await expect(wizard.getByLabel("Пароль", { exact: true })).toHaveValue("");
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "В черновик" }).click();
  await apply(page);
  await page.getByRole("dialog").getByRole("button", { name: "Позже" }).click();
  const [from, copy] = [await catalog(stand, "corp.local"), await catalog(stand, "LDAP 1")];
  expect(copy?.host).toBe(from?.host);
  expect(copy?.filter).toBe(from?.filter);
});

test("F311: сохранённый пароль проверяют только с прежним сервером; из меню — в окне", async ({ page, openApp }) => {
  await openApp();
  await openTab(page, "Подключение");
  const main = page.locator("main");
  const run = main.getByRole("button", { name: "Проверить подключение" });
  await run.click();
  await expect(main.getByRole("status")).toHaveText("Подключение работает");
  await main.getByLabel("Сервер").fill("dc.other.invalid");
  await expect(run).toBeDisabled();
  await expect(main).toContainText("ввести пароль учётной записи");
  await main.getByLabel("Пароль", { exact: true }).fill("Other-1");
  await run.click();
  await expect(main.getByRole("status")).toContainText("Сервер не найден или не отвечает");
  await menu(page, "Проверить подключение");
  await expect(page.getByRole("dialog")).toContainText("Сервер не найден или не отвечает");
});

test("F313: группу добавляют по DN; без ролей план спрашивает и оставляет её в черновике", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openTab(page, "Группы каталога");
  const main = page.locator("main");
  await main.getByRole("button", { name: "Добавить группу по DN" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("DN группы").fill("Guards");
  await expect(dialog).toContainText("DN записан неверно");
  await dialog.getByLabel("DN группы").fill("CN=Night-Guards,OU=Groups,DC=corp,DC=local");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog).toContainText("Каталог ещё не возвращал эту группу");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "В черновик" }).click();
  await expect(main.getByRole("row").filter({ hasText: "Night-Guards" })).toContainText("без ролей");

  await apply(page);
  await expect(dialog).toContainText("У группы каталога нет ролей");
  await expect(dialog).toContainText("CORP\\Night-Guards");
  await expect(dialog.getByRole("button", { name: "Применить без этих групп" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Вернуться" }).click();
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).last().click();

  // Есть и другая правка: она уходит, группа ждёт
  await main.getByRole("tab", { name: "Подключение" }).click();
  await main.getByLabel("Base DN").fill("DC=corp,DC=local,DC=x");
  await apply(page);
  await dialog.getByRole("button", { name: "Применить без этих групп" }).click();
  await expect(page.getByText("В черновике остались группы без ролей: 1")).toBeVisible();
  expect((await read(stand)).groups.some((g) => g.name.includes("Night-Guards"))).toBe(false);
  await apply(page);
  await clickApply(dialog.getByRole("button", { name: "Применить всё" }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
  expect((await read(stand)).groups.some((g) => g.name.includes("Night-Guards"))).toBe(true);

  // Каталог такой группы не знает: после синхронизации это видно в её строке
  await main.getByRole("tab", { name: "Группы каталога" }).click();
  const row = main.getByRole("row").filter({ hasText: "Night-Guards" });
  await expect(row).not.toContainText("Каталог не вернул эту группу");
  await main.getByRole("button", { name: "Синхронизировать сейчас" }).click();
  await expect(row).toContainText("Каталог не вернул эту группу", { timeout: 20_000 });
});

test("F313: в другом режиме подключить группу нельзя, кнопка возвращает режим «Группы»", async ({ page, openApp }) => {
  await openApp();
  await openTab(page, "Подключение");
  const main = page.locator("main");
  await pick(main, "Режим поиска", "Пользователи в группах");
  await main.getByRole("tab", { name: "Группы каталога" }).click();
  await expect(main).toContainText("Сейчас режим — «Пользователи в группах»");
  await expect(main).toContainText("Пользователей из каталога: 126. При первом входе система не создаёт пользователя");
  await expect(main.getByRole("button", { name: "Добавить группу по DN" })).toHaveCount(0);
  await expect(main.getByRole("checkbox", { checked: false })).toHaveCount(0);
  await main.getByRole("button", { name: "Включить режим «Группы»" }).click();
  await expect(main.getByRole("button", { name: "Добавить группу по DN" })).toBeVisible();
});

for (const keep of [false, true])
  test(`F336: удалить каталог — пользователи и группы ${keep ? "остаются" : "уходят с ним"}`, async ({
    page,
    openApp,
    stand,
  }) => {
    const before = await read(stand);
    const id = before.catalogs.find((c) => c.name === "corp.local")?.id;
    const people = before.users.filter((u) => u.catalogId === id).map((u) => u.id);
    const groups = before.groups.filter((g) => g.source?.catalogId === id).map((g) => g.name);
    expect(people.length).toBeGreaterThan(0);
    await page.clock.install();
    await openApp();
    await openTab(page, "Подключение");
    await menu(page, "Удалить каталог");
    const dialog = page.getByRole("dialog");
    const go = dialog.getByRole("button", { name: "Удалить", exact: true });
    await expect(go).toBeDisabled();
    if (keep) await dialog.getByRole("radio", { name: /Оставить пользователей и группы/ }).check();
    await expect(dialog).toContainText(`из ${String(people.length)}`);
    await expect(dialog).not.toContainText("не использовавш");
    await dialog.getByRole("textbox").fill(String(keep ? 1 : 1 + people.length));
    await go.click();
    await page.clock.runFor(16_000);
    const plan = await openPlan(page);
    await expect(plan).toContainText("Удалить каталог corp.local");
    await plan.getByRole("button", { name: "Применить", exact: true }).click();
    await expect.poll(async () => (await read(stand)).catalogs.some((c) => c.id === id)).toBe(false);
    const after = await read(stand);
    expect(after.users.filter((u) => people.includes(u.id))).toHaveLength(keep ? people.length : 0);
    expect(after.users.some((u) => u.catalogId === id)).toBe(false);
    expect(after.groups.filter((g) => groups.includes(g.name))).toHaveLength(keep ? groups.length : 0);
    expect(after.groups.some((g) => g.source?.catalogId === id)).toBe(false);
  });

test("F338: лицензия без LDAP — каталогов нет ни в дереве, ни у групп", async ({ page, openApp }) => {
  await page.route(/\/licenses(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items: { kind: string; total: number | null }[] };
    for (const x of body.items) if (x.kind === "ldap") x.total = 0;
    await route.fulfill({ response: res, json: body });
  });
  await openApp();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  const tree = page.locator("#tree");
  await expect(tree.getByRole("treeitem").filter({ hasText: "Группы пользователей" }).first()).toBeVisible();
  await expect(tree.getByRole("treeitem").filter({ hasText: "Каталоги" })).toHaveCount(0);
  await tree.getByRole("treeitem").filter({ hasText: "Группы пользователей" }).first().click();
  await expect(page.locator("main").getByRole("button", { name: "Каталоги" })).toHaveCount(0);
});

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

test("не администратор каталог не меняет: сервер отклонил бы весь пакет", async ({ page, openApp, stand }) => {
  await openApp();
  await giveGuard(stand.url, ["USERS_RIGHTS_SETUP"], "ALL");
  const res = await fetch(`${stand.url}/test/act-as`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "olga" }),
  });
  expect(res.ok).toBe(true);
  await page.reload();
  await openTab(page, "Подключение");
  const main = page.locator("main");
  await expect(main).toContainText("Каталог меняет только администратор");
  await expect(main.getByLabel("Режим поиска")).toBeDisabled();
  await main.getByRole("button", { name: "Действия" }).click();
  for (const name of ["Копировать каталог", "Удалить каталог…"])
    await expect(page.getByRole("menuitem", { name })).toBeDisabled();
  await page.keyboard.press("Escape");
  await openCatalogs(page);
  await expect(main.getByRole("button", { name: "Добавить каталог" })).toBeDisabled();
});

test("F345: каталоги — в дереве с числом пользователей, в списке есть поиск и меню", async ({
  page,
  openApp,
  stand,
}) => {
  const { users, catalogs } = await read(stand);
  const n = users.filter((u) => u.catalogId === catalogs.find((c) => c.name === "corp.local")?.id).length;
  await openApp();
  await openCatalogs(page);
  const row = page.locator("main").getByRole("row").filter({ hasText: "corp.local" });
  await expect(row.getByRole("cell").last()).toHaveText(String(n));
  await row.click({ button: "right" });
  for (const item of ["Открыть", "Проверить подключение", "Синхронизировать", "Копировать каталог", "Удалить каталог…"])
    await expect(page.getByRole("menuitem", { name: item })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("main").getByPlaceholder("Найти каталог по названию или серверу").fill("нет такого");
  await expect(row).toHaveCount(0);
  const node = page.locator("#tree").getByRole("treeitem").filter({ hasText: "corp.local" });
  await expect(node).toContainText(String(n));
  await node.click();
  await expect(page.locator("main").getByRole("heading", { level: 1 })).toContainText("corp.local");
});
