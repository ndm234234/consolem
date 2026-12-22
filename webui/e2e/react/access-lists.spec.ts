import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Группа «Списки, команды и дерево» раздела «Права» — F343, F321, F342
test.use({ ui: "new" });

const role = (n: number) => `8000000${n}-0000-4000-8000-000000000000`;
const [INSTALLER, GUARD, VIEWER] = [role(2), role(4), role(6)];

interface User {
  id: string;
  login: string;
  createdDate?: string | null;
  roleIds: string[];
  roleUntil: Record<string, string>;
  webSessions: number;
  mobileSessions: number;
  catalogId?: string | null;
  enabled: boolean;
}
interface Group {
  id: string;
  name: string;
  memberIds: string[];
}
interface Role {
  id: string;
  name: string;
  global: object;
}
const get = async <T>(url: string) => ((await (await fetch(url)).json()) as { items: T[] }).items;
const userOf = async (url: string, login: string) => {
  const found = (await get<User>(`${url}/access/users?limit=1000`)).find((u) => u.login === login);
  if (!found) throw new Error(`нет пользователя ${login}`);
  return found;
};
const roleOf = async (url: string, name: string) => {
  const { roles } = (await (await fetch(`${url}/access`)).json()) as { roles: Role[] };
  const found = roles.find((r) => r.name === name);
  if (!found) throw new Error(`нет роли ${name}`);
  return found;
};
const groups = (url: string) => get<Group>(`${url}/access/groups?limit=1000`);
const post = async (url: string, body: object) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok).toBe(true);
};
const actAs = (url: string, login: string) => post(`${url}/test/act-as`, { login });
/** Правка раздела прямо на сервере: от администратора. */
const edit = async (url: string, kind: "user" | "group" | "role", id: string, patch: object) => {
  const { version, roles } = (await (await fetch(`${url}/access`)).json()) as { version: string; roles: Role[] };
  const list = kind === "role" ? roles : await get<{ id: string }>(`${url}/access/${kind}s?limit=1000`);
  const value = list.find((x) => x.id === id);
  await post(`${url}/access/apply`, {
    version,
    changes: [{ kind, op: "set", id, value: { ...value, ...patch } }],
    history: [],
    cellHistory: [],
  });
};

const main = (page: Page) => page.locator("main");
const dialog = (page: Page) => page.getByRole("dialog");
const tree = (page: Page) => page.getByRole("tree", { name: "Права" });
const nodes = (page: Page, name: string) => tree(page).getByRole("treeitem").filter({ hasText: name });
const node = (page: Page, name: string) => nodes(page, name).first();
const open = async (page: Page, name: string) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await node(page, name).click();
};
const tab = (page: Page, name: string) => main(page).getByRole("tab", { name, exact: true });
/** Строки таблицы без заголовка */
const rows = (page: Page) =>
  main(page)
    .getByRole("row")
    .filter({ has: page.getByRole("cell") });
const rowOf = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text }).first();
const header = (page: Page, name: string) => main(page).getByRole("columnheader").filter({ hasText: name });
const find = (page: Page) => main(page).getByPlaceholder("Поиск по логину");
const findRole = (page: Page) => main(page).getByPlaceholder("Поиск по имени роли");
const funnel = (page: Page) => main(page).getByRole("button", { name: "Фильтр списка" });
const search = (page: Page) => page.getByPlaceholder(/^Имя, IP/);
const menu = async (page: Page, row: Locator, item: string) => {
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};
/** Полоса «что сделать с выбранными» */
const bar = (page: Page) => main(page).getByRole("toolbar", { name: "Действия над выбранными" });
const action = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
/** Пункт «Ещё» на полосе */
const more = async (page: Page, item: string) => {
  await action(page, "Ещё").click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};
const check = async (page: Page, ...logins: string[]) => {
  for (const login of logins) {
    await find(page).fill(login);
    await page.getByRole("checkbox", { name: new RegExp(`${login}$`) }).check();
  }
};
const next = (page: Page) => dialog(page).getByRole("button", { name: "Далее" }).click();
const toDraft = (page: Page) =>
  dialog(page)
    .getByRole("button", { name: /^В черновик/ })
    .click();
const apply = async (page: Page) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  await clickApply(dialog(page).getByRole("button", { name: "Применить", exact: true }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
};
const copyOf = async (page: Page, login: string) => {
  await open(page, "Пользователи");
  await find(page).fill(login);
  await menu(page, rowOf(page, login), "Создать копию…");
};

test.describe("F343: списки", () => {
  test("воронка отбирает по источнику, группе и почте, сброс не трогает поиск", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await expect(main(page).getByRole("button", { name: /^Из LDAP/ })).toHaveCount(0);
    await funnel(page).click();
    await main(page).getByRole("button", { name: /^LDAP/ }).click();
    await main(page).getByLabel("Группа").selectOption({ label: "CORP\\IT-Admins" });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("it.chief");
    await expect(main(page)).toContainText("Показано 1 из 387");
    await main(page).getByLabel("Группа").selectOption({ label: "Любая" });
    await main(page).getByLabel("E-mail", { exact: true }).fill("PETROV@corp");
    await find(page).fill("ivan");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("ivan");
    await funnel(page).click();
    await expect(main(page)).toContainText("E-mail содержит «PETROV@corp»");
    await main(page).getByRole("button", { name: "Сбросить фильтр" }).click();
    await expect(find(page)).toHaveValue("ivan");
    await expect(main(page)).not.toContainText("E-mail содержит");
  });

  test("«Добавлен» включает оба дня, перевёрнутый промежуток называет ошибку и никого не скрывает", async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    const all = await get<User>(`${stand.url}/access/users?limit=1000`);
    const day = all.find((u) => u.login === "ivan")?.createdDate ?? "";
    const same = all.filter((u) => u.createdDate === day);
    expect(same.length).toBeLessThan(10);
    await open(page, "Пользователи");
    await funnel(page).click();
    await main(page).getByLabel("Добавлен с").fill(day);
    await main(page).getByLabel("Добавлен по").fill(day);
    await expect(rows(page)).toHaveCount(same.length);
    await expect(rowOf(page, "ivan")).toBeVisible();
    await main(page).getByLabel("Добавлен по").fill("2000-01-01");
    await expect(main(page)).toContainText("Начало позже конца");
    await expect(main(page)).toContainText("Показано 387 из 387");
    // У кого даты нет, тот под промежуток не подходит
    await main(page).getByLabel("Добавлен с").fill("");
    await main(page).getByLabel("Добавлен по").fill("2100-01-01");
    await find(page).fill("admin.backup");
    await expect(main(page)).toContainText("Ничего не найдено");
  });

  test("столбцы и их порядок остаются после перезагрузки, обычные можно вернуть", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await expect(header(page, "E-mail")).toHaveCount(0);
    await main(page).getByRole("button", { name: "Столбцы" }).click();
    const list = dialog(page);
    await expect(list.getByRole("checkbox", { name: "Логин" })).toBeDisabled();
    await list.getByRole("checkbox", { name: "E-mail" }).check();
    await list.getByRole("button", { name: "Выше: E-mail" }).click();
    await list.getByRole("checkbox", { name: "Роли" }).uncheck();
    const heads = main(page).getByRole("columnheader");
    const order = [/Логин/, /E-mail/, /Имя/, /2FA/, /Последний вход/, /Состояние/];
    await expect(heads.filter({ hasText: /./ })).toHaveText(order);
    await page.reload();
    await open(page, "Пользователи");
    await expect(heads.filter({ hasText: /./ })).toHaveText(order);
    await main(page).getByRole("button", { name: "Столбцы" }).click();
    await dialog(page).getByRole("button", { name: "Вернуть обычные столбцы" }).click();
    await expect(heads.filter({ hasText: /./ })).toHaveText([
      /Логин/,
      /Имя/,
      /Роли/,
      /2FA/,
      /Последний вход/,
      /Состояние/,
    ]);
  });

  test("порядок столбцов меняет мышь", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await main(page).getByRole("button", { name: "Столбцы" }).click();
    const items = dialog(page).getByRole("listitem");
    const from = await items.filter({ hasText: "Состояние" }).getByTitle("Перетащить").boundingBox();
    const to = await items.filter({ hasText: "Имя" }).boundingBox();
    if (!from || !to) throw new Error("столбцов не видно");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x, to.y + 40, { steps: 5 });
    await page.mouse.move(from.x, to.y + to.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(main(page).getByRole("columnheader").nth(2)).toContainText("Состояние");
  });

  test("сортировка: по возрастанию, по убыванию, обычный порядок; пустые в конце", async ({ page, openApp, stand }) => {
    await openApp();
    const logins = (await get<User>(`${stand.url}/access/users?limit=1000`)).map((u) => u.login);
    logins.sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
    await open(page, "Пользователи");
    const first = rows(page).first();
    const usual = await first.textContent();
    const login = header(page, "Логин");
    await login.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(login).toHaveAttribute("aria-sort", "ascending");
    await expect(first).toContainText(logins[0] ?? "");
    await page.keyboard.press("Enter");
    await expect(login).toHaveAttribute("aria-sort", "descending");
    await expect(first).toContainText(logins.at(-1) ?? "");
    await page.keyboard.press("Enter");
    await expect(login).toHaveAttribute("aria-sort", "none");
    await expect(first).toHaveText(usual ?? "");
    await header(page, "Последний вход").getByRole("button").click();
    await expect(first).not.toContainText("никогда");
  });

  test("роль раскрывается: её пользователи, остальные — по кнопке; столбцы не двигаются", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    const guard = rowOf(page, "Посты охраны");
    const width = async () => (await header(page, "Функции").boundingBox())?.x;
    const was = await width();
    await guard.getByRole("button", { name: "Пользователи роли «Охрана»" }).click();
    const people = main(page).getByRole("table", { name: "Пользователи роли «Охрана»" });
    await expect(people.getByRole("row")).toHaveCount(13);
    expect(await width()).toBe(was);
    await main(page)
      .getByRole("button", { name: /^Показать ещё/ })
      .click();
    expect(await people.getByRole("row").count()).toBeGreaterThan(200);
    // Строка роли открывает роль, как раньше
    await rowOf(page, "Монтаж и наладка").getByRole("button", { name: "Пусконаладчик", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Пусконаладчик");
  });

  test("роль находят по её пользователю: он виден сразу", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    await findRole(page).fill("ivan");
    const people = main(page).getByRole("table", { name: "Пользователи роли «Оператор»" });
    await expect(people.getByRole("button", { name: "ivan", exact: true })).toBeVisible();
    await expect(people.getByRole("button", { name: "petr", exact: true })).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: "Аудитор", exact: true })).toHaveCount(0);
  });

  test("«Каталоги LDAP» — вкладка раздела, все вкладки стоят в одну строку", async ({ page, openApp }) => {
    await page.setViewportSize({ width: 1366, height: 680 });
    await openApp();
    await open(page, "Роли");
    await tab(page, "Каталоги LDAP").click();
    await expect(main(page).getByRole("button", { name: "Добавить каталог" })).toBeVisible();
    await expect(tab(page, "Каталоги LDAP")).toHaveAttribute("aria-selected", "true");
    await expect(main(page).getByRole("row").filter({ hasText: "corp.local" })).toBeVisible();
    const tops: number[] = [];
    for (const one of await main(page).getByRole("tab").all()) tops.push((await one.boundingBox())?.y ?? -1);
    expect(tops).toHaveLength(7);
    expect(new Set(tops).size).toBe(1);
  });
});

test.describe("F321: выбор и команды", () => {
  test("Shift выбирает от прошлой галочки до этой и пропускает себя", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    const box = (n: number) => rows(page).nth(n).getByRole("checkbox");
    await expect(box(0)).toBeDisabled();
    await box(4).click();
    await box(1).click({ modifiers: ["Shift"] });
    await expect(main(page)).toContainText("Выбрано 4");
    await box(7).focus();
    await page.keyboard.press("Shift+Space");
    await expect(main(page)).toContainText("Выбрано 7");
    await page.keyboard.press("Escape");
    // Своя строка — внутри промежутка
    await header(page, "Логин").getByRole("button").click();
    await find(page).fill("ми");
    const logins = rows(page).locator("td:nth-child(2) button");
    await expect(logins.nth(1)).toHaveText("admin.backup");
    const me = (await logins.allTextContents()).indexOf("root");
    expect(me).toBeGreaterThan(0);
    await box(me - 1).click();
    await box(me + 1).click({ modifiers: ["Shift"] });
    await expect(main(page)).toContainText("Выбрано 2");
    await expect(box(me)).not.toBeChecked();
  });

  test("панель называет источник выбранных", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await check(page, "ivan");
    await expect(bar(page)).toContainText("Выбрано 1");
    await expect(bar(page).getByText("LDAP", { exact: true })).toBeVisible();
    await check(page, "auditor");
    await expect(bar(page)).toContainText("Выбрано 2");
    await expect(bar(page).getByText("локальные и LDAP", { exact: true })).toBeVisible();
    // ivan выбран, но слова поиска его скрыли
    await expect(bar(page)).toContainText("из них 1 не в списке");
  });

  test("на вкладке «Роли» выбирают роли или пользователей, но не вместе", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    await findRole(page).fill("olga");
    const person = main(page).getByRole("checkbox", { name: /olga/ });
    await expect(person).toHaveCount(2);
    await person.first().check();
    // Один пользователь в двух ролях — один выбранный
    await expect(person.nth(1)).toBeChecked();
    await expect(main(page)).toContainText("Выбрано 1");
    await expect(action(page, "Назначить роль…")).toBeVisible();
    // Всех выбирают у каждой роли, общей ссылки на полосе нет
    await expect(bar(page).getByRole("button", { name: /^Выбрать всех/ })).toHaveCount(0);
    const people = main(page).getByRole("table", { name: /^Пользователи роли/ });
    await expect(people.getByRole("button", { name: "Снять выделение" })).toHaveCount(2);
    const guard = rowOf(page, "Посты охраны").getByRole("checkbox").first();
    await expect(guard).toBeDisabled();
    await expect(guard).toHaveAccessibleName(/Выбраны пользователи/);
    await page.keyboard.press("Escape");
    await guard.check();
    await expect(person.first()).toBeDisabled();
    await expect(person.first()).toHaveAccessibleName(/Выбраны роли/);
    await expect(main(page).getByRole("button", { name: "Назначить пользователей…" })).toBeEnabled();
  });

  test("выбраны роли — на вкладке «Пользователи» полоса говорит об этом и снимает выбор", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    await rowOf(page, "Монтаж и наладка").getByRole("checkbox").check();
    await tab(page, "Пользователи").click();
    await expect(bar(page)).toContainText("Выбраны роли: 1");
    await expect(bar(page).getByRole("button", { name: /^Выбрать всех/ })).toHaveCount(0);
    await expect(main(page).getByRole("checkbox", { name: /admin\. Выбраны роли/ })).toBeDisabled();
    await action(page, "Снять выделение").click();
    await main(page)
      .getByRole("checkbox", { name: /admin$/ })
      .check();
    await expect(bar(page)).toContainText("Выбрано 1");
  });

  test("«Выбрать всех» у роли называет обратное действие, когда выбраны все", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    await main(page).getByRole("button", { name: "Пользователи роли «Пусконаладчик»" }).click();
    const people = main(page).getByRole("table", { name: "Пользователи роли «Пусконаладчик»" });
    await people.getByRole("button", { name: "Выбрать всех (2)" }).click();
    await expect(bar(page)).toContainText("Выбрано 2");
    await people.getByRole("button", { name: "Снять выделение" }).click();
    await expect(bar(page)).toContainText("Отметить роли");
  });

  test("несколько ролей получают пользователей сразу, прежний срок роли остаётся", async ({ page, openApp, stand }) => {
    const before = await userOf(stand.url, "olga");
    await openApp();
    await open(page, "Роли");
    await rowOf(page, "Монтаж и наладка").getByRole("checkbox").check();
    await rowOf(page, "Посты охраны").getByRole("checkbox").check();
    await main(page).getByRole("button", { name: "Назначить пользователей…" }).click();
    for (const login of ["olga", "auditor"]) {
      await dialog(page)
        .getByPlaceholder(/^Логин, имя/)
        .fill(login);
      await dialog(page)
        .getByRole("checkbox", { name: new RegExp(`^${login}`) })
        .check();
    }
    await toDraft(page);
    await apply(page);
    const olga = await userOf(stand.url, "olga");
    expect(olga.roleIds).toEqual(expect.arrayContaining([INSTALLER, GUARD]));
    expect(olga.roleUntil[GUARD]).toBe(before.roleUntil[GUARD]);
    expect((await userOf(stand.url, "auditor")).roleIds).toEqual(expect.arrayContaining([INSTALLER, GUARD]));
  });

  test("меню пользователя: сменить роль, выключить; себе — нельзя, причина названа", async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    await open(page, "Пользователи");
    await rowOf(page, "это вы").click({ button: "right" });
    for (const name of ["Назначить роли…", "Снять роли…", "Сменить роль…", "Выключить"])
      await expect(page.getByRole("menuitem", { name })).toBeDisabled();
    await page.keyboard.press("Escape");
    await find(page).fill("ivan");
    // У ivan роль только от группы: личных снять нечего
    await rowOf(page, "ivan").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Снять роли…" })).toBeDisabled();
    await page.getByRole("menuitem", { name: "Выключить" }).click();
    await dialog(page).getByRole("button", { name: "Выключить" }).click();
    await apply(page);
    expect((await userOf(stand.url, "ivan")).enabled).toBe(false);
  });
});

test.describe("полоса выбранных", () => {
  for (const name of ["Пользователи", "Роли"])
    test(`${name}: без выбора действий нет, первая галочка таблицу не двигает`, async ({ page, openApp }) => {
      await page.setViewportSize({ width: 1366, height: 680 });
      await openApp();
      await open(page, name);
      const [mainAction, hint] =
        name === "Роли"
          ? ["Назначить пользователей…", "Отметить роли, чтобы изменить несколько сразу"]
          : ["Назначить роль…", "Отметить пользователей, чтобы изменить нескольких сразу"];
      const place = async () => [await bar(page).boundingBox(), await rows(page).first().boundingBox()];
      await expect(bar(page)).toContainText(hint);
      await expect(bar(page).getByRole("button")).toHaveCount(1);
      await expect(bar(page).getByRole("button")).toHaveText(/^Выбрать вс/);
      const before = await place();
      expect(before[0]?.height).toBe(36);
      await rows(page).nth(1).getByRole("checkbox").check();
      await expect(action(page, mainAction)).toBeVisible();
      expect(await place()).toEqual(before);
      await action(page, "Снять выделение").click();
      await expect(action(page, mainAction)).toHaveCount(0);
      expect(await place()).toEqual(before);
    });

  test("выбрать всех: себя консоль не берёт и говорит об этом", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await action(page, "Выбрать всех найденных (386)").click();
    await expect(bar(page)).toContainText("Выбрано 386");
    await bar(page).getByText("без вас").hover();
    await expect(page.getByRole("tooltip")).toContainText("Консоль убрала вас из выборки");
  });

  test("отбор «Выключены» назван словами, счётчики его учитывают, «Сбросить фильтр» его снимает", async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    const off = (await get<User>(`${stand.url}/access/users?limit=1000`)).filter((u) => !u.enabled);
    await open(page, "Пользователи");
    await expect(main(page).getByRole("button", { name: /^Выключены/ })).toHaveCount(0);
    await funnel(page).click();
    const chip = main(page).getByRole("button", { name: /^Выключены/ });
    await chip.click();
    await expect(main(page).getByRole("button", { name: /^LDAP/ })).toContainText(
      String(off.filter((u) => u.catalogId).length),
    );
    // Второй щелчок снимает
    await chip.click();
    await expect(main(page)).toContainText("Показано 387 из 387");
    await chip.click();
    await funnel(page).click();
    await expect(main(page)).toContainText(`Показано ${off.length} из 387: Выключены`);
    await main(page).getByRole("button", { name: "Сбросить фильтр" }).click();
    await expect(main(page)).toContainText("из 387 пользователей");
    await expect(main(page)).not.toContainText("Выключены");
  });

  test("«Ещё»: каждое действие открывает своё окно, файл — только с выбранными", async ({ page, openApp }) => {
    const ask = page.locator("[role=dialog], [role=alertdialog]");
    await openApp();
    await open(page, "Пользователи");
    await check(page, "guard3", "guard4");
    for (const [item, title] of [
      ["Снять роль…", /^Снять роли/],
      ["Сменить роль…", /^Сменить роль/],
      ["Срок роли…", /^Срок роли/],
      ["Выключить", /^Выключить/],
      ["Срок учётной записи…", /^Срок учётной записи/],
      ["Удалить…", /^Удалить/],
    ] as const) {
      await more(page, item);
      await expect(ask).toContainText(title);
      await ask.getByRole("button", { name: /^Отмен/ }).click();
      await expect(ask).toHaveCount(0);
    }
    const download = page.waitForEvent("download");
    await more(page, "Экспорт выбранных в CSV (2)");
    const text = await readFile(await (await download).path(), "utf8");
    expect(text.trim().split("\n")).toHaveLength(3);
    await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
    await more(page, "Выключить");
    await ask.getByRole("button", { name: "Выключить" }).click();
    await expect(page.getByRole("button", { name: "Применить…" })).toBeVisible();
    await more(page, "Включить");
    await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
  });

  test("«Экспорт CSV» у поиска выгружает найденных, а не выбранных", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await check(page, "ivan", "guard3");
    const button = main(page).getByRole("button", { name: "Экспорт CSV", exact: true });
    const found = Number(
      /из (\d+)/.exec(
        (await main(page)
          .getByText(/^Показано:/)
          .textContent()) ?? "",
      )?.[1],
    );
    const download = page.waitForEvent("download");
    await button.click();
    const text = await readFile(await (await download).path(), "utf8");
    expect(text.trim().split("\n")).toHaveLength(found + 1);
    expect(text).not.toMatch(/^"?ivan"?;/m);
  });

  test("в группу и из группы: список групп открыт у «Ещё», Esc возвращает фокус и не снимает выбор", async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    await open(page, "Пользователи");
    await check(page, "auditor");
    await action(page, "Ещё").click();
    const from = page.getByRole("menuitem", { name: "Из группы…" });
    await expect(from).toBeDisabled();
    await expect(from).toHaveAttribute("title", "Выбранные пользователи не входят ни в одну группу");
    await page.keyboard.press("Escape");
    await expect(action(page, "Ещё")).toBeFocused();
    await more(page, "В группу…");
    await expect(page.getByRole("menuitem", { name: /^Стажёры/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem")).toHaveCount(0);
    await expect(action(page, "Ещё")).toBeFocused();
    await expect(bar(page)).toContainText("Выбрано 1");
    await more(page, "В группу…");
    await page.getByRole("menuitem", { name: /^Стажёры/ }).click();
    await apply(page);
    const { id } = await userOf(stand.url, "auditor");
    const members = async () => (await groups(stand.url)).find((g) => g.name === "Стажёры")?.memberIds;
    expect(await members()).toContain(id);
    await more(page, "Из группы…");
    await expect(page.getByRole("menuitem")).toHaveCount(1);
    await page.getByRole("menuitem", { name: /^Стажёры/ }).click();
    await apply(page);
    expect(await members()).not.toContain(id);
  });

  test("участники роли: действия на полосе, «Экспорт CSV» — у поиска", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Охрана");
    await main(page)
      .getByRole("tab", { name: /^Назначения/ })
      .click();
    await expect(action(page, "Снять роль")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: "Экспорт CSV" })).toBeVisible();
    await page.getByRole("checkbox", { name: /guard3$/ }).check();
    for (const name of ["Снять роль", "Сменить роль…", "Срок роли…"]) await expect(action(page, name)).toBeVisible();
    await expect(action(page, "Экспорт CSV")).toHaveCount(0);
  });

  test("«Действия» на странице пользователя: «Создать копию…» открывает мастер копии", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Пользователи");
    await find(page).fill("olga");
    await main(page).getByRole("button", { name: "olga", exact: true }).click();
    await main(page).getByRole("button", { name: "Действия", exact: true }).click();
    await page.getByRole("menuitem", { name: "Создать копию…" }).click();
    await expect(dialog(page)).toContainText("Копия пользователя olga");
  });
});

test.describe("F321: копия пользователя", () => {
  test("пользователь LDAP: копия локальная, сроки ролей, группы и лимиты — с ним", async ({ page, openApp, stand }) => {
    await openApp();
    const manual = (await groups(stand.url)).filter((g) => /^Стажёры|^Видеостены/.test(g.name));
    const olga = await userOf(stand.url, "olga");
    for (const g of manual)
      if (!g.memberIds.includes(olga.id))
        await edit(stand.url, "group", g.id, { memberIds: [...g.memberIds, olga.id] });
    await edit(stand.url, "user", olga.id, { roleIds: [...olga.roleIds, VIEWER] });
    await page.reload();
    await copyOf(page, "olga");
    const wizard = dialog(page);
    await expect(wizard).toContainText("Копия пользователя olga");
    await expect(wizard).toContainText("Копия будет локальной. Задать пароль");
    await expect(wizard.getByLabel("Логин")).toHaveValue("User1");
    await expect(wizard.getByLabel("Имя")).toHaveValue("");
    await wizard.getByRole("button", { name: "Сгенерировать" }).click();
    await next(page);
    await expect(wizard.getByText(/^Охрана —/)).toContainText("до ");
    await expect(wizard.getByText(/^Только просмотр —/)).toContainText("бессрочно");
    await wizard.getByRole("checkbox", { name: /^Видеостены/ }).uncheck();
    await next(page);
    await expect(wizard).toContainText("Стажёры");
    await expect(wizard).not.toContainText("Видеостены");
    await expect(wizard).toContainText(/Охрана \(до /);
    await toDraft(page);
    await apply(page);
    const copy = await userOf(stand.url, "User1");
    expect(copy).toMatchObject({
      roleUntil: { [GUARD]: olga.roleUntil[GUARD] },
      webSessions: olga.webSessions,
      mobileSessions: olga.mobileSessions,
    });
    expect(copy.catalogId ?? null).toBeNull();
    expect([...copy.roleIds].sort()).toEqual([GUARD, VIEWER].sort());
    const now = (await groups(stand.url)).filter((g) => g.memberIds.includes(copy.id));
    expect(now.map((g) => g.name)).toEqual(["Стажёры"]);
  });

  test("роль с прошедшим сроком копия не берёт, общий срок действует на все роли", async ({ page, openApp, stand }) => {
    await openApp();
    await copyOf(page, "installer2");
    const wizard = dialog(page);
    await expect(wizard).toContainText("Консоль не копирует роль «Пусконаладчик»: её срок прошёл");
    await wizard.getByRole("button", { name: "Сгенерировать" }).click();
    await next(page);
    const box = wizard.getByRole("checkbox", { name: /^Пусконаладчик/ });
    await expect(box).not.toBeChecked();
    await wizard.getByRole("checkbox", { name: /^Аудитор/ }).check();
    await wizard.getByRole("checkbox", { name: /^Охрана —/ }).check();
    await wizard.getByLabel("Роли действуют до").fill("2099-05-01");
    await next(page);
    await toDraft(page);
    await apply(page);
    const { roleIds, roleUntil } = await userOf(stand.url, "User1");
    expect(roleIds.length).toBeGreaterThan(1);
    for (const id of roleIds) expect(roleUntil[id]).toContain("2099-05-01");
  });

  test("роль только от группы каталога: мастер называет её и просит отметить", async ({ page, openApp }) => {
    await openApp();
    await copyOf(page, "ivan");
    await expect(dialog(page)).toContainText("Роль «Оператор» пользователь получает от группы каталога");
  });
  test("не администратор: «Администратора» консоль не копирует и говорит об этом", async ({ page, openApp, stand }) => {
    await openApp();
    const chief = await roleOf(stand.url, "Старший охраны");
    await edit(stand.url, "role", chief.id, { global: { ...chief.global, ur: "ALL" } });
    await actAs(stand.url, "chief.guard");
    await page.reload();
    await copyOf(page, "admin.backup");
    await expect(dialog(page)).toContainText(
      "Консоль не копирует роль «Администратор»: её назначает только администратор",
    );
    await dialog(page).getByRole("button", { name: "Сгенерировать" }).click();
    await next(page);
    await expect(dialog(page).getByRole("checkbox", { name: /^Администратор/ })).toHaveCount(0);
  });
});

test.describe("F342: дерево", () => {
  test("поиск показывает пользователя под ролью, F3 ходит по кругу, сброс возвращает прежнее", async ({
    page,
    openApp,
  }) => {
    await openApp();
    await open(page, "Роли");
    const before = await tree(page).getByRole("treeitem").count();
    await search(page).fill("ivan");
    await expect(nodes(page, "ivan")).toHaveCount(2);
    await expect(page.getByText("Найдено: 2")).toBeVisible();
    await page.keyboard.press("F3");
    await expect(page.getByText("Результат 1 из 2")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("ivan");
    await expect(nodes(page, "ivan").first()).toHaveAttribute("aria-selected", "true");
    await expect(nodes(page, "ivan").nth(1)).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("F3");
    await expect(nodes(page, "ivan").nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("F3");
    await expect(page.getByText("Результат 1 из 2")).toBeVisible();
    await page.keyboard.press("Shift+F3");
    await expect(page.getByText("Результат 2 из 2")).toBeVisible();
    await search(page).fill("");
    await expect(nodes(page, "Оператор").first()).toHaveAttribute("aria-expanded", "false");
    await node(page, "Роли").click();
    expect(await tree(page).getByRole("treeitem").count()).toBe(before);
  });

  test("найденных сотни: дерево рисует порцию, шаг доходит до последнего", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    await search(page).fill("guard");
    await expect(page.getByText(/^Найдено: \d{3}$/)).toBeVisible();
    expect(await tree(page).getByRole("treeitem").count()).toBeLessThan(120);
    await expect(nodes(page, "Ещё").last()).toBeVisible();
    await page.keyboard.press("Shift+F3");
    const current = tree(page).getByRole("treeitem", { selected: true });
    await expect(current).toHaveCount(1);
    await expect(current).toBeInViewport();
    await expect(page.getByText(/^Результат (\d+) из \1$/)).toBeVisible();
  });

  test("выбор не мешает дереву показать открытое: шаг по найденным и переход из таблицы", async ({ page, openApp }) => {
    const current = tree(page).getByRole("treeitem", { selected: true });
    await openApp();
    await open(page, "Роли");
    await node(page, "Пусконаладчик").click({ modifiers: ["ControlOrMeta"] });
    await search(page).fill("guard");
    await expect(page.getByText(/^Найдено: \d{3}$/)).toBeVisible();
    await page.keyboard.press("Shift+F3");
    await expect(page.getByText(/^Результат (\d+) из \1$/)).toBeVisible();
    await expect(current).toHaveCount(1);
    await expect(current).toBeInViewport();
    await search(page).fill("");
    await node(page, "Пользователи").click();
    await check(page, "guard1");
    await find(page).fill("commissioning");
    await main(page).getByRole("button", { name: "commissioning", exact: true }).click();
    await expect(current).toHaveCount(1);
    await expect(current).toContainText("commissioning");
    await expect(current).toBeInViewport();
  });

  test("роль раскрывает своих пользователей, «Ещё N» ведёт на «Назначения»", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    const guard = nodes(page, "Охрана").first();
    await guard.focus();
    await page.keyboard.press("ArrowRight");
    await expect(guard).toHaveAttribute("aria-expanded", "true");
    // Под «Охраной» — 12 пользователей и «Ещё N»
    const people = tree(page).locator('[aria-level="3"]');
    await expect(people.nth(12)).toHaveText(/^Ещё \d+$/);
    await people.nth(12).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Охрана");
    await expect(main(page).getByRole("tab", { name: /^Назначения/ })).toHaveAttribute("aria-selected", "true");
    await people.first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("olga");
    await expect(tree(page).getByRole("treeitem", { selected: true })).toHaveCount(1);
    await expect(people.first()).toHaveAttribute("aria-selected", "true");
  });

  test("Ctrl и Shift выбирают в дереве, список показывает тот же выбор, щелчок и Esc снимают", async ({
    page,
    openApp,
  }) => {
    await openApp();
    await open(page, "Роли");
    await node(page, "Пусконаладчик").click({ modifiers: ["ControlOrMeta"] });
    await nodes(page, "Охрана")
      .first()
      .click({ modifiers: ["Shift"] });
    await expect(main(page)).toContainText("Выбрано 3");
    await expect(rowOf(page, "Дежурная смена").getByRole("checkbox")).toBeChecked();
    await expect(node(page, "Оператор")).toHaveAttribute("aria-selected", "true");
    await rowOf(page, "Дежурная смена").getByRole("checkbox").uncheck();
    await expect(node(page, "Оператор")).toHaveAttribute("aria-selected", "false");
    // Свою роль не выбрать
    await node(page, "Администратор").click({ modifiers: ["ControlOrMeta"] });
    await expect(main(page)).toContainText("Выбрано 2");
    await page.keyboard.press("Escape");
    await expect(bar(page)).toContainText("Отметить роли, чтобы изменить несколько сразу");
    await node(page, "Пусконаладчик").click({ modifiers: ["ControlOrMeta"] });
    await node(page, "Аудитор").click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Аудитор");
    await node(page, "Роли").click();
    await expect(bar(page)).toContainText("Отметить роли, чтобы изменить несколько сразу");
  });

  test("выбор пропадает, когда из раздела ушли", async ({ page, openApp }) => {
    await openApp();
    await open(page, "Роли");
    await node(page, "Пусконаладчик").click({ modifiers: ["ControlOrMeta"] });
    await expect(main(page)).toContainText("Выбрано 1");
    await page.getByRole("tab", { name: "Опции", exact: true }).click();
    await page.getByRole("tab", { name: "Права", exact: true }).click();
    await expect(bar(page)).toContainText("Отметить роли, чтобы изменить несколько сразу");
  });
});

test("вошедший без права менять видит списки, но не выбирает и не меняет", async ({ page, openApp, stand }) => {
  // Уровень «Права на папки и объекты»: пользователей и роли он не меняет
  await openApp();
  await actAs(stand.url, "chief.guard");
  await page.reload();
  await open(page, "Роли");
  await expect(rows(page).first()).toBeVisible();
  await expect(main(page).getByRole("checkbox")).toHaveCount(0);
  await expect(tree(page)).not.toHaveAttribute("aria-multiselectable");
  await node(page, "Оператор").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Оператор");
  await node(page, "Пользователи").click();
  await funnel(page).click();
  await expect(main(page).getByLabel("Группа")).toBeVisible();
  await expect(main(page).getByRole("checkbox")).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Экспорт CSV" })).toHaveCount(0);
  await rowOf(page, "ivan").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: /копию|роли|роль|Выключить|Удалить/ })).toHaveCount(0);
});
