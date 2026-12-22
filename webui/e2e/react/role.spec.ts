import type { Page } from "@playwright/test";
import { expect, skipCountdown, test } from "../stand.ts";

// Группа «Роль» раздела «Права» — F294, F295, F296, F317, F318
test.use({ ui: "new" });

const role = (n: number) => `8000000${n}-0000-4000-8000-000000000000`;
const [ADMIN, OPERATOR, AUDITOR] = [role(1), role(3), role(7)];
const ROOT = "90000001-0000-4000-8000-000000000000";

type Levels = Record<string, Record<string, string>>;
interface Role {
  id: string;
  name: string;
  comment: string;
  loginSchedule: number;
  scheduleId?: string | null;
  supervision: { roleId: string | null; login: boolean; export: boolean };
  global: { unr: boolean; feat: string[]; depth: number; restr: Record<string, boolean>; [key: string]: unknown };
  kindAccess: Record<string, string>;
  folderAccess: Levels;
}
interface User {
  id: string;
  login: string;
  roleIds: string[];
}
interface Schedule {
  id: string;
  name: string;
  kind: string;
  builtin?: boolean;
  owner?: object | null;
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const roles = async (url: string) => (await read<{ roles: Role[] }>(`${url}/access`)).roles;
const named = async (url: string, name: string) => (await roles(url)).find((r) => r.name === name);
const byId = async (url: string, id: string) => (await roles(url)).find((r) => r.id === id);
const users = async (url: string) => (await read<{ items: User[] }>(`${url}/access/users?limit=1000`)).items;
const user = async (url: string, login: string) => (await users(url)).find((u) => u.login === login);
const schedules = async (url: string) => (await read<{ items: Schedule[] }>(`${url}/schedules`)).items;
const shared = async (url: string) => {
  const found = (await schedules(url)).find((s) => !s.builtin && !s.owner);
  if (!found) throw new Error("В наборе нет общего расписания");
  return found;
};
const objects = async (url: string, id: string) => {
  const { items } = await read<{ items: { objectId: string; levels: object }[] }>(
    `${url}/access/roles/${id}/objects?limit=1000`,
  );
  return items.map((x) => [x.objectId, x.levels] as const).sort(([a], [b]) => (a < b ? -1 : 1));
};

const section = (page: Page) => page.getByRole("tab", { name: "Права", exact: true }).click();
const node = (page: Page, name: string) => page.getByRole("treeitem").filter({ hasText: name }).first();
const open = async (page: Page, name: string) => {
  await section(page);
  await node(page, name).click();
};
const main = (page: Page) => page.locator("main");
const dialog = (page: Page) => page.getByRole("dialog");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Применить черновик; вернёт текст плана. */
const apply = async (page: Page) => {
  await button(page, "Применить…").click();
  // Последствия для людей план считает после списка изменений
  await expect(dialog(page)).not.toContainText("Загрузка…");
  const plan = await dialog(page).innerText();
  await dialog(page).getByRole("button", { name: "Применить", exact: true }).click();
  await expect(button(page, "Применить…")).toHaveCount(0);
  // Окно закрывается и возвращает фокус: поле, в котором уже работают, приняло бы это за уход
  await expect(dialog(page)).toHaveCount(0);
  return plan;
};
const menu = async (page: Page, name: string, item: string | RegExp) => {
  await node(page, name).click({ button: "right" });
  await page.getByRole("menuitem", { name: item }).click();
};
const pick = (page: Page, name: string) => main(page).getByRole("checkbox", { name: `Выбрать роль «${name}»` });
const next = (page: Page) => dialog(page).getByRole("button", { name: "Далее" }).click();

test("F296: имя, комментарий и расписание — в плане «было → стало» и на сервере", async ({ page, openApp, stand }) => {
  await openApp();
  const night = await shared(stand.url);
  await open(page, "Оператор");
  await main(page).getByLabel("Имя роли").fill("  Оператор смены ");
  await main(page).getByLabel("Комментарий").fill("Пост 1");
  await main(page).getByLabel("Расписание входа").selectOption({ label: night.name });
  // Правка другой карточки той же роли ничего не теряет
  await main(page).getByLabel("Глубина просмотра архива").fill("7");
  await expect(main(page).locator("h1")).toContainText("Роль «Оператор смены»");
  await expect(main(page)).toContainText(`вход: «${night.name}»`);
  await expect(main(page).getByText("В плане", { exact: true })).toBeVisible();
  const plan = await apply(page);
  expect(plan).toContain("имя: «Оператор» → «Оператор смены»");
  expect(plan).toContain("комментарий: «Дежурная смена» → «Пост 1»");
  expect(plan).toContain(`вход: в любое время → «${night.name}»`);
  expect(plan).toContain("глубина архива: 30 дн. → 7 дн.");
  expect(plan).toContain("У роли «Оператор смены» меняются условия входа");
  expect(plan).not.toContain("Изменения не затрагивают вход");
  expect(await byId(stand.url, OPERATOR)).toMatchObject({
    name: "Оператор смены",
    comment: "Пост 1",
    scheduleId: night.id,
    loginSchedule: 0,
  });
});

test("F296: плохое имя в черновик не идёт и не теряется, «Отменить» возвращает карточку", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Оператор");
  const name = main(page).getByLabel("Имя роли");
  await name.fill("");
  await expect(main(page)).toContainText("Введите имя роли");
  await name.fill(" охрана ");
  await name.blur();
  await expect(main(page)).toContainText("Роль с таким именем уже есть");
  await expect(button(page, "Применить…")).toHaveCount(0);
  await main(page)
    .getByRole("tab", { name: /^История/ })
    .click();
  await main(page)
    .getByRole("tab", { name: /^Права/ })
    .click();
  await expect(name).toHaveValue(" охрана ");
  await main(page).getByLabel("Комментарий").fill("Другой");
  await main(page).getByLabel("Комментарий").blur();
  await expect(button(page, "Применить…")).toBeVisible();
  await main(page).getByRole("button", { name: "Отменить" }).click();
  await expect(name).toHaveValue("Оператор");
  await expect(main(page).getByLabel("Комментарий")).toHaveValue("Дежурная смена");
  await expect(button(page, "Применить…")).toHaveCount(0);
});

test("F296: встроенная роль — только чтение", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Администратор");
  for (const label of ["Имя роли", "Комментарий", "Расписание входа"])
    await expect(main(page).getByLabel(label)).toBeDisabled();
});

test("F294: «Создать копию…» переносит все права, папки и исключения, но не людей", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await section(page);
  await menu(page, "Оператор", "Создать копию…");
  await expect(dialog(page).getByLabel("Имя роли")).toHaveValue("Оператор (копия)");
  await expect(dialog(page)).toContainText("Пользователей роли она не скопирует");
  await next(page);
  await expect(dialog(page)).toContainText("Ещё 3 папки и 4 исключения из роли «Оператор»");
  await next(page);
  await next(page);
  await expect(dialog(page)).toContainText("Ещё 3 папки и 4 исключения из роли «Оператор»");
  await expect(dialog(page)).toContainText("глубина архива 30 дн.");
  await dialog(page).getByRole("button", { name: "В черновик" }).click();
  const plan = await apply(page);
  expect(plan).toContain("Права роли «Оператор (копия)» на объекты: 4 объекта");
  const from = await byId(stand.url, OPERATOR);
  const copy = await named(stand.url, "Оператор (копия)");
  for (const key of ["comment", "loginSchedule", "supervision", "global", "kindAccess", "folderAccess"] as const)
    expect(copy?.[key], key).toEqual(from?.[key]);
  expect(copy?.scheduleId ?? null).toBe(from?.scheduleId ?? null);
  expect(await objects(stand.url, copy?.id ?? "")).toEqual(await objects(stand.url, OPERATOR));
  expect((await users(stand.url)).filter((u) => u.roleIds.includes(copy?.id ?? ""))).toEqual([]);
});

test("F294, F318: глубину архива задают в мастере, план новой роли её называет", async ({
  page,
  openApp,
  stand,
  browserName,
}) => {
  await openApp();
  await section(page);
  await menu(page, "Оператор", "Создать копию…");
  const depth = dialog(page).getByLabel("Глубина просмотра архива");
  await expect(depth).toHaveValue("30");
  await depth.fill("1,5");
  await expect(dialog(page).getByRole("button", { name: "Далее" })).toBeDisabled();
  await depth.fill("8");
  // Как человек: список единиц раскрывают щелчком. После выбора окно забирает фокус, и поле ухода не видит
  await dialog(page).getByLabel("Единица глубины архива").click();
  if (browserName === "firefox") {
    // Раскрытый список Firefox рисует вне страницы: щелчком до пункта не достать
    await dialog(page).getByLabel("Единица глубины архива").selectOption("h");
  } else await dialog(page).getByRole("option", { name: "ч", exact: true }).click();
  await next(page);
  await next(page);
  await next(page);
  await expect(dialog(page)).toContainText("Ограничения роли: глубина архива 8 ч");
  await dialog(page).getByRole("button", { name: "В черновик" }).click();
  expect(await apply(page)).toContain("Ограничения роли «Оператор (копия)»: глубина архива 8 ч");
  expect((await named(stand.url, "Оператор (копия)"))?.global.depth).toBe(8);
});

test("F294: имя по умолчанию меняется с основой, пока его не правили; копия администратора — без его статуса", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await section(page);
  await button(page, "Новая роль").click();
  const name = dialog(page).getByLabel("Имя роли");
  const base = dialog(page).getByLabel("На основе");
  await expect(name).toHaveValue("Роль 1");
  await base.selectOption(`role:${AUDITOR}`);
  await expect(name).toHaveValue("Аудитор (копия)");
  await base.selectOption(`role:${ADMIN}`);
  await expect(name).toHaveValue("Администратор (копия)");
  await name.fill("Заместитель");
  await base.selectOption("");
  await base.selectOption(`role:${ADMIN}`);
  await expect(name).toHaveValue("Заместитель");
  await next(page);
  await expect(dialog(page)).toContainText("Статус администратора консоль не копирует");
  await next(page);
  await next(page);
  await dialog(page).getByRole("button", { name: "В черновик" }).click();
  await apply(page);
  const { access } = await read<{ access: { features: string[]; levels: Record<string, string[]> } }>(
    `${stand.url}/reference`,
  );
  const made = await named(stand.url, "Заместитель");
  expect(made?.global).toMatchObject({
    unr: false,
    depth: 0,
    restr: {},
    ur: access.levels["ur"]?.at(-1),
    map: access.levels["map"]?.at(-1),
  });
  expect([...(made?.global.feat ?? [])].sort()).toEqual([...access.features].sort());
  expect(made?.kindAccess).toMatchObject({ cam: access.levels["cam"]?.at(-1), macro: access.levels["macro"]?.at(-1) });
});

test("F294: исключения не прочитались — ошибка на виду, неполной копии нет", async ({ page, openApp }) => {
  await page.route(`**/access/roles/${OPERATOR}/objects*`, (route) => route.abort());
  await openApp();
  await section(page);
  await expect(main(page).getByText("Права сейчас недоступны", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Новая роль" })).toHaveCount(0);
  await page.unroute(`**/access/roles/${OPERATOR}/objects*`);
  await main(page).getByRole("button", { name: "Повторить" }).click();
  await expect(main(page).getByRole("button", { name: "Новая роль" })).toBeVisible();
});

test("F295: две роли одной правкой, пользователи по умолчанию остаются без ролей", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await section(page);
  await pick(page, "Пусконаладчик").check();
  await pick(page, "Подрядчик").check();
  await button(page, "Удалить…").click();
  await expect(dialog(page)).toContainText("Удалить 2 роли?");
  await expect(dialog(page)).toContainText("Эти роли назначены 3 пользователям");
  await expect(dialog(page)).toContainText("У 3 из них нет других ролей:");
  await expect(dialog(page).getByRole("radio", { name: /^Оставить их без ролей/ })).toBeChecked();
  await dialog(page).getByRole("textbox").fill("2");
  await dialog(page).getByRole("button", { name: "Удалить", exact: true }).click();
  await skipCountdown(page);
  await expect(button(page, "Применить…")).toBeVisible();
  await apply(page);
  const left = (await roles(stand.url)).map((r) => r.name);
  expect(left).not.toContain("Пусконаладчик");
  expect(left).not.toContain("Подрядчик");
  expect((await user(stand.url, "contractor"))?.roleIds).toEqual([]);
  const groups = await read<{ items: { name: string; roleIds: string[] }[] }>(`${stand.url}/access/groups?limit=1000`);
  expect(groups.items.find((g) => g.name === "Подрядчики")?.roleIds).toEqual([]);
});

test("F295: план говорит, какая роль остаётся у человека через группу", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp();
  await section(page);
  await pick(page, "Пусконаладчик").check();
  await button(page, "Удалить…").click();
  await dialog(page).getByRole("textbox").fill("1");
  await dialog(page).getByRole("button", { name: "Удалить", exact: true }).click();
  await skipCountdown(page);
  expect(await apply(page)).toMatch(
    /Личные роли пользователя installer2: нет\. Через группы у него остаётся: «Подрядчик» до /,
  );
});

/** Удалить две роли вместе с теми, у кого других ролей нет: 2 + 3. */
const removeWithUsers = async (page: Page) => {
  await section(page);
  await pick(page, "Пусконаладчик").check();
  await pick(page, "Подрядчик").check();
  await button(page, "Удалить…").click();
  await dialog(page)
    .getByRole("radio", { name: /^Удалить этих пользователей/ })
    .check();
  await expect(dialog(page)).toContainText("число удаляемых ролей и пользователей вместе: 5");
  await dialog(page).getByRole("textbox").fill("2");
  await expect(dialog(page).getByRole("button", { name: "Удалить", exact: true })).toBeDisabled();
  await dialog(page).getByRole("textbox").fill("5");
  await dialog(page).getByRole("button", { name: "Удалить", exact: true }).click();
};
test("F295: «Отменить» в отсчёте отменяет всё удаление", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp();
  await removeWithUsers(page);
  await expect(page.getByText("2 роли и 3 пользователя", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Отменить" }).click();
  await skipCountdown(page, 5);
  await expect(button(page, "Применить…")).toHaveCount(0);
});
test("F295: вместе с ролями — и пользователи; кто получил роль за время отсчёта, остаётся", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp();
  await removeWithUsers(page);
  // Пока идёт отсчёт, contractor получает другую роль
  await node(page, "Пользователи").click();
  await page.getByPlaceholder("Поиск по логину").fill("contractor");
  await page.getByRole("button", { name: "contractor", exact: true }).click();
  await page.getByRole("button", { name: "Изменить роли…" }).click();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /^Аудитор/ })
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^В черновик/ })
    .click();
  // По секунде: уведомление живёт 2 с, а отсчёт на медленной машине кончается в начале промотки
  const kept = page.getByText("Консоль не удалила 1 пользователя", { exact: false });
  for (let s = 0; s < 15 && !(await kept.isVisible()); s++) await page.clock.runFor(1000);
  await expect(kept).toBeVisible();
  await apply(page);
  const logins = (await users(stand.url)).map((u) => u.login);
  expect(logins).toContain("contractor");
  expect(logins).not.toContain("commissioning");
  expect(logins).not.toContain("installer2");
  expect((await user(stand.url, "contractor"))?.roleIds).toEqual([AUDITOR]);
});

test("F295: пользователь из черновика на удаление получил роль на сервере — остаётся", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp();
  await removeWithUsers(page);
  await skipCountdown(page, 5);
  await expect(button(page, "Применить…")).toBeVisible();
  const { version } = await read<{ version: string }>(`${stand.url}/access`);
  const was = await user(stand.url, "contractor");
  const res = await fetch(`${stand.url}/access/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version,
      history: [],
      cellHistory: [],
      changes: [{ kind: "user", id: was?.id, op: "set", value: { ...was, roleIds: [AUDITOR] } }],
    }),
  });
  expect(res.ok).toBe(true);
  await expect(page.getByText("Консоль не удалила 1 пользователя", { exact: false })).toBeVisible();
  expect(await apply(page)).not.toContain("Удалить пользователя contractor");
  expect((await user(stand.url, "contractor"))?.roleIds).toEqual([AUDITOR]);
  expect(await user(stand.url, "commissioning")).toBeUndefined();
});

test("F295: пользователей каталога LDAP окно называет отдельно", async ({ page, openApp }) => {
  await openApp();
  await section(page);
  await pick(page, "Только просмотр").check();
  await button(page, "Удалить…").click();
  await expect(dialog(page)).not.toContainText("LDAP");
  await dialog(page)
    .getByRole("radio", { name: /^Удалить этих пользователей/ })
    .check();
  await expect(dialog(page)).toContainText(/\d+ из них — из каталога LDAP\. Синхронизация может создать/);
});

test("F295: встроенную и свою роль удалить нельзя, причина названа", async ({ page, openApp, stand }) => {
  await openApp();
  const { version } = await read<{ version: string }>(`${stand.url}/access`);
  const me = (await users(stand.url)).find((u) => u.id === ROOT);
  const value = { ...me, roleIds: [ADMIN, AUDITOR] };
  const res = await fetch(`${stand.url}/access/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version,
      history: [],
      cellHistory: [],
      changes: [{ kind: "user", id: ROOT, op: "set", value }],
    }),
  });
  expect(res.status, await res.text()).toBe(200);
  await page.reload();
  await section(page);
  await expect(pick(page, "Администратор")).toBeDisabled();
  await expect(page.getByTitle("Встроенную роль удалить нельзя")).toHaveCount(1);
  await expect(pick(page, "Аудитор")).toBeDisabled();
  await expect(page.getByTitle("Вы состоите в этой роли")).toHaveCount(1);
  await page.getByRole("button", { name: /^Выбрать все роли/ }).click();
  await expect(main(page).getByText("Выбрано 7", { exact: false })).toBeVisible();
  await node(page, "Аудитор").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: /^Удалить роль/ })).toBeDisabled();
});

test("F295: удаление подтверждающей роли предупреждает, чьё подтверждение исчезнет", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Охрана");
  await main(page).getByLabel("Подтверждение супервизором").selectOption({ label: "роль «Аудитор»" });
  await expect(main(page)).toContainText("Если у пользователя есть и роль «Аудитор», подтверждение ему не нужно");
  await menu(page, "Аудитор", /^Удалить роль/);
  await expect(dialog(page)).toContainText("Роль «Охрана» больше не потребует подтверждения");
});

test("F317: расписания системы, старый код, снятие расписания", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Подрядчик");
  const field = main(page).getByLabel("Расписание входа");
  await expect(field.locator("option:checked")).toHaveText("Ночная смена 20:00–08:00");
  const offered = await field.locator("option").allInnerTexts();
  const all = await schedules(stand.url);
  expect(offered[0]).toBe("В любое время");
  expect(offered).not.toContain("Всегда");
  expect(offered).toContain("Никогда");
  for (const s of all) expect(offered.includes(s.name), s.name).toBe(!s.owner && s.name !== "Всегда");
  const picked = await shared(stand.url);
  await field.selectOption({ label: picked.name });
  // Старого кода у роли больше нет — нет его и в списке
  await expect(field.locator("option", { hasText: "Ночная смена 20:00–08:00" })).toHaveCount(0);
  await apply(page);
  expect(await byId(stand.url, role(8))).toMatchObject({ scheduleId: picked.id, loginSchedule: 0 });
  await field.selectOption({ label: "В любое время" });
  await apply(page);
  const free = await byId(stand.url, role(8));
  expect([free?.scheduleId ?? null, free?.loginSchedule]).toEqual([null, 0]);
});

test("F317: расписания не прочитались — ошибка под полем, выбор роли цел", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Оператор");
  const field = main(page).getByLabel("Расписание входа");
  await field.selectOption({ label: "Никогда" });
  await apply(page);
  await page.route(/\/schedules(\?|$)/, (route) => route.abort());
  await page.reload();
  await open(page, "Оператор");
  await expect(main(page)).toContainText("Консоль не прочитала расписания");
  await expect(field.locator("option:checked")).toHaveText("расписание не прочитано");
  await main(page).getByLabel("Комментарий").fill("Другой");
  await main(page).getByLabel("Комментарий").blur();
  await expect(main(page)).toContainText("вход: расписание не прочитано");
  await page.unroute(/\/schedules(\?|$)/);
  await main(page).getByRole("button", { name: "Повторить" }).click();
  await expect(field.locator("option:checked")).toHaveText("Никогда");
});

test("F317: без возможности accessRoleSchedule — прежний список по коду", async ({ page, openApp, stand }) => {
  await page.route("**/reference", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { capabilities: { features: string[] } };
    body.capabilities.features = body.capabilities.features.filter((f) => f !== "accessRoleSchedule");
    await route.fulfill({ response, json: body });
  });
  await openApp();
  await open(page, "Оператор");
  const field = main(page).getByLabel("Расписание входа");
  await expect(field.locator("option")).toHaveText([
    "В любое время",
    "Рабочие дни 08:00–20:00",
    "Ночная смена 20:00–08:00",
  ]);
  await field.selectOption("code:1");
  await apply(page);
  expect((await byId(stand.url, OPERATOR))?.loginSchedule).toBe(1);
});

const openSchedule = async (page: Page, name: string) => {
  await page.getByRole("tab", { name: "Автоматизация", exact: true }).click();
  await page.getByRole("treeitem", { name: "Расписания" }).first().click();
  await node(page, name).click();
};
const removeSchedule = async (page: Page) => {
  await main(page).getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Удалить/ }).click();
};
test("F317: роли не прочитались — окно удаления расписания не говорит «не используется»", async ({
  page,
  openApp,
  stand,
}) => {
  await page.route(/\/access(\?|$)/, (route) => route.abort());
  await openApp();
  await openSchedule(page, (await shared(stand.url)).name);
  await removeSchedule(page);
  await expect(dialog(page)).toContainText("Консоль не прочитала роли");
  await expect(dialog(page)).not.toContainText("Расписание нигде не используется");
});
test("F317: удаление расписания называет роли, чей вход закроется", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  const picked = await shared(stand.url);
  await open(page, "Оператор");
  await main(page).getByLabel("Расписание входа").selectOption({ label: picked.name });
  await apply(page);
  await openSchedule(page, picked.name);
  await expect(main(page)).toContainText("Роли — расписание входа: «Оператор»");
  await removeSchedule(page);
  await expect(dialog(page)).not.toContainText("Расписание нигде не используется");
  await expect(dialog(page)).toContainText(
    "Роль «Оператор» получит расписание «Никогда»: её пользователи не смогут войти",
  );
  await dialog(page).getByRole("textbox").fill("1");
  await dialog(page)
    .getByRole("button", { name: /^Удалить/ })
    .click();
  await skipCountdown(page);
  const never = (await schedules(stand.url)).find((s) => s.builtin && s.kind === "never");
  await expect.poll(async () => (await byId(stand.url, OPERATOR))?.scheduleId).toBe(never?.id);
});

test("F318: глубина в часах и днях", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Оператор");
  const depth = main(page).getByLabel("Глубина просмотра архива");
  const unit = main(page).getByLabel("Единица глубины архива");
  await expect(depth).toHaveValue("30");
  // Одна смена единицы значение не меняет
  await unit.selectOption("h");
  await expect(depth).toHaveValue("720");
  await unit.blur();
  await expect(button(page, "Применить…")).toHaveCount(0);
  // По буквам: «1» — уже число, но после «1,5» в черновике остаётся прежнее
  await depth.fill("");
  await depth.pressSequentially("1,5");
  await depth.press("Enter");
  await expect(main(page)).toContainText("Ввести целое число: 0 или больше");
  await expect(button(page, "Применить…")).toHaveCount(0);

  // Число и единицу вводят вместе: «8», потом «ч» — это 8 часов, а не 8 дней
  await depth.fill("8");
  await unit.focus();
  await unit.selectOption("h");
  await unit.blur();
  const plan = await apply(page);
  expect(plan).toContain("глубина архива: 30 дн. → 8 ч");
  expect((await byId(stand.url, OPERATOR))?.global.depth).toBe(8);

  // 8 часов в днях — не ноль и не «без ограничения»
  await unit.selectOption("d");
  await expect(depth).toHaveValue("");
  await expect(main(page)).toContainText("Сейчас 8 ч: это не целое число дней");
  await depth.focus();
  await depth.blur();
  await expect(unit).toHaveValue("h");
  await expect(depth).toHaveValue("8");
  await expect(button(page, "Применить…")).toHaveCount(0);

  await button(page, "Сравнить роли").click();
  await expect(main(page).getByRole("row", { name: /^Глубина/ })).toContainText("8 ч");
  await node(page, "Оператор").click();
  await depth.fill("");
  await expect(main(page)).toContainText("Без ограничения: роль показывает весь архив");
  await depth.blur();
  expect(await apply(page)).toContain("глубина архива: 8 ч → без ограничения");
  expect((await byId(stand.url, OPERATOR))?.global.depth).toBe(0);
});
