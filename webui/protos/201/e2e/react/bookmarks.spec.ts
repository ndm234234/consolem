import type { Page } from "@playwright/test";
import { applyOptions, domainsOf, foot, foreign, isOnline, openPlan, planOf, undoOptions } from "../options-plan.ts";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });

// Закладки камеры: категории и наибольшую длину задают у домена («Опции» → «Закладки»), а выбирают их в форме закладки камеры.
const CAMERA = "30000044-0000-4000-8000-000000000000";
const DOMAIN = "Домен 1";
interface Bookmarks {
  maxHours?: number;
  categories?: Record<string, { name: string }>;
}
interface Saved {
  bookmarks?: Bookmarks;
}
interface Mark {
  id: string;
  note: string;
  type: string;
  occurred: string;
  to?: string;
  categories?: string[];
  confidential?: boolean;
}
async function domainOne(url: string) {
  const domain = (await domainsOf(url)).find((d) => d.name === DOMAIN);
  if (!domain) throw new Error(`В наборе нет домена «${DOMAIN}»`);
  return { uid: domain.uid, bookmarks: (domain.properties as Saved).bookmarks ?? {} };
}
const categoriesOf = async (url: string) => (await domainOne(url)).bookmarks.categories ?? {};
const names = async (url: string) =>
  Object.values(await categoriesOf(url))
    .map((c) => c.name)
    .sort();
const idOf = async (url: string, name: string) =>
  Object.entries(await categoriesOf(url)).find(([, c]) => c.name === name)?.[0] ?? "";
const setBookmarks = async (url: string, bookmarks: object) =>
  foreign(url, `/units/${(await domainOne(url)).uid}`, { properties: { bookmarks } });
const marksOf = async (url: string) =>
  ((await (await fetch(`${url}/units/${CAMERA}/bookmarks?limit=100`)).json()) as { items: Mark[] }).items;

const field = (page: Page, name: string) => page.getByRole("textbox", { name: `Название категории «${name}»` });
const newName = (page: Page) => page.getByRole("textbox", { name: "Название новой категории" });
const drop = (page: Page, name: string) => page.getByRole("button", { name: `Удалить категорию «${name}»` });
const main = (page: Page) => page.getByRole("main");
/** Ошибка у поля названия. */
const wrong = (page: Page) => page.locator(".bm-card").getByRole("alert");
const chip = (page: Page, name: string) => page.getByRole("group", { name: "Категории" }).getByRole("button", { name });
const add = (page: Page) => main(page).getByRole("button", { name: "Добавить", exact: true });
const row = (page: Page, text: string) => main(page).getByRole("listitem").filter({ hasText: text });
/** Подсказка под курсором. */
const tip = (page: Page) => page.locator("#kit-tip[data-open]");
/** Форма новой закладки у камеры. */
async function openForm(page: Page) {
  await main(page).getByRole("button", { name: "Закладка", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Комментарий" })).toBeFocused();
}
/** Система без этой возможности. */
const without = (page: Page, feature: string) =>
  page.route(/^[^?]*:\d+\/reference(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { capabilities: { features: string[] } };
    body.capabilities.features = body.capabilities.features.filter((f) => f !== feature);
    await route.fulfill({ response: answer, json: body });
  });

test("категории закладок: добавить, переименовать и удалить — правки ждут в плане, «Отменить» возвращает прежнее", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=marks");
  const before = await categoriesOf(stand.url);
  await newName(page).fill("Драка");
  await newName(page).press("Enter");
  await expect(newName(page)).toHaveValue("");
  await expect(field(page, "Драка")).toBeVisible();
  await field(page, "Для полиции").fill("Для следствия");
  await drop(page, "Кража").click();
  await expect(page.getByText("Категория исчезнет у всех закладок. Сами закладки останутся.")).toBeVisible();
  expect(await categoriesOf(stand.url), "до «Применить» сервер прежний").toEqual(before);

  const plan = await openPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: "категория «Кража»" })).toContainText(
    "Удалить. Сами закладки останутся, но этой категории у них не будет",
  );
  await expect(plan.getByRole("row").filter({ hasText: "категория «Драка»" })).toContainText("Добавить");
  await expect(plan.getByRole("row").filter({ hasText: "название категории «Для полиции»" })).toContainText(
    /Для полиции\s*Для следствия/,
  );
  await plan.getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  const police = await idOf(stand.url, "Для следствия");
  expect(before[police]?.name, "у переименованной категории id прежний").toBe("Для полиции");
  expect(await names(stand.url)).toEqual(["Для следствия", "Драка", "Погрузка и разгрузка", "Проход без пропуска"]);
  await undoOptions(page);
  await expect
    .poll(() => categoriesOf(stand.url), "«Отменить» возвращает те же категории с теми же id")
    .toEqual(before);
});

test("негодное название: повтор и пустое поле называют ошибку и не дают показать план", async ({ page, openApp }) => {
  await openApp("#opt=marks");
  const button = main(page).getByRole("button", { name: "Добавить категорию" });
  await expect(button).toBeDisabled();
  await button.hover({ force: true });
  await expect(tip(page)).toHaveText("Сначала ввести название новой категории");
  await newName(page).fill(" кража ");
  await expect(wrong(page)).toHaveText("Категория с таким названием уже есть");
  await expect(button).toBeDisabled();
  await newName(page).press("Enter");
  await expect(foot(page)).toBeHidden();
  await newName(page).fill("");

  await field(page, "Для полиции").fill("Кража");
  await expect(wrong(page)).toHaveText("Категория с таким названием уже есть");
  await field(page, "Для полиции").fill("");
  await expect(wrong(page)).toHaveText("Ввести название категории");
  await expect(foot(page)).toContainText(`Исправить названия категорий закладок: ${DOMAIN} — Для полиции`);
  await expect(foot(page).getByRole("button", { name: /^Показать план/ })).toBeDisabled();
  await field(page, "Для полиции").fill("Для полиции");
  await expect(foot(page)).toBeHidden();
});

test("удалённую в плане категорию возвращают «Вернуть» и то же название: id у неё прежний", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=marks");
  const id = await idOf(stand.url, "Кража");
  await drop(page, "Кража").click();
  await main(page).getByRole("button", { name: "Вернуть", exact: true }).click();
  await expect(field(page, "Кража")).toBeVisible();
  await expect(foot(page)).toBeHidden();

  await drop(page, "Кража").click();
  await newName(page).fill("кража");
  await main(page).getByRole("button", { name: "Добавить категорию" }).click();
  await expect(field(page, "Кража")).toBeVisible();
  await expect(foot(page), "прежняя категория на месте — менять нечего").toBeHidden();
  expect(await idOf(stand.url, "Кража")).toBe(id);
});

test("категорию удалили — закладка камеры осталась, а категории у неё нет", async ({ page, openApp, stand }) => {
  await openApp("#opt=marks");
  const theft = await idOf(stand.url, "Кража");
  const marked = (await marksOf(stand.url)).find((m) => m.categories?.includes(theft));
  if (!marked) throw new Error("В наборе нет закладки с категорией «Кража»");
  await drop(page, "Кража").click();
  await applyOptions(page);
  const now = (await marksOf(stand.url)).find((m) => m.id === marked.id);
  expect(now?.note).toBe(marked.note);
  expect(now?.categories ?? []).not.toContain(theft);
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${CAMERA}&tab=view`);
  await page.getByRole("tab", { name: /^Закладки/ }).click();
  await expect(row(page, marked.note)).toBeVisible();
  await expect(row(page, marked.note)).not.toContainText("Кража");
});

test("закладка без комментария: хватит категории; у конфиденциальной в списке замок, экспорт берёт названия категорий", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const had = new Set((await marksOf(stand.url)).map((m) => m.id));
  await openForm(page);
  await expect(add(page)).toBeDisabled();
  await add(page).hover({ force: true });
  await expect(tip(page)).toHaveText("Ввести комментарий или выбрать категорию");
  await page.getByText("Конфиденциальная закладка", { exact: true }).hover();
  await expect(tip(page)).toContainText("Такую закладку видят только люди, у роли которых есть функция");
  await chip(page, "Для полиции").click();
  await chip(page, "Проход без пропуска").click();
  await page.getByRole("checkbox", { name: "Конфиденциальная закладка" }).check();
  await add(page).click();
  const mine = async () => (await marksOf(stand.url)).filter((m) => !had.has(m.id));
  await expect.poll(async () => (await mine()).length).toBe(1);
  const [made] = await mine();
  expect(made).toMatchObject({ note: "", type: "moment", confidential: true });
  expect(made?.categories?.toSorted()).toEqual(
    [await idOf(stand.url, "Для полиции"), await idOf(stand.url, "Проход без пропуска")].toSorted(),
  );
  // Форма готова к следующей закладке: категории и флажок сняты
  await expect(chip(page, "Для полиции")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("checkbox", { name: "Конфиденциальная закладка" })).not.toBeChecked();
  const line = main(page).getByRole("listitem").filter({ hasText: "Для полиции" }).filter({ hasText: "Проход" });
  await expect(line.getByRole("img", { name: "Конфиденциальная закладка" })).toBeVisible();
  await line.getByRole("button", { name: "Экспорт", exact: true }).click();
  await expect(main(page).getByLabel("Комментарий", { exact: true })).toHaveValue("Для полиции, Проход без пропуска");
});

test("закладка длиннее предела домена: форма называет предел и не отправляет, короче — сохраняет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await setBookmarks(stand.url, { maxHours: 3 });
  await openForm(page);
  await page.getByRole("textbox", { name: "Комментарий" }).fill("Долгая погрузка");
  await main(page).getByLabel("Тип закладки").selectOption({ label: "Отрезок" });
  await main(page).getByLabel("Длина", { exact: true }).fill("4");
  await main(page).getByLabel("Единица длины").selectOption({ label: "ч" });
  await expect(main(page).getByRole("alert")).toHaveText(
    "Наибольшая длина закладки в этом домене — 3 ч. Уменьшить длину.",
  );
  await expect(add(page)).toBeDisabled();
  await main(page).getByLabel("Длина", { exact: true }).fill("0");
  await expect(main(page).getByRole("alert")).toHaveText("Ввести длину больше нуля");
  await main(page).getByLabel("Длина", { exact: true }).fill("3");
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await add(page).click();
  const made = async () => (await marksOf(stand.url)).find((m) => m.note === "Долгая погрузка");
  await expect.poll(async () => (await made())?.type).toBe("span");
  const mark = await made();
  expect(Date.parse(mark?.to ?? "") - Date.parse(mark?.occurred ?? "")).toBe(3 * 3600_000);
});

test("наибольшая длина: одна строка на все домены, план и сервер", async ({ page, openApp, stand }) => {
  await openApp("#opt=marks");
  await main(page).getByLabel("Наибольшая длина", { exact: true }).fill("24");
  await main(page).getByLabel("Наибольшая длина", { exact: true }).press("Enter");
  await openPlan(page);
  const online = (await domainsOf(stand.url)).filter(isOnline);
  expect(online.length, "в наборе несколько доменов на связи").toBeGreaterThan(1);
  await expect(planOf(page).getByRole("row").filter({ hasText: "Наибольшая длина" })).toHaveText(
    online.map(() => /24 ч/),
  );
  await planOf(page).getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  const saved = (await domainsOf(stand.url)).filter(isOnline).map((d) => (d.properties as Saved).bookmarks?.maxHours);
  expect(saved).toEqual(online.map(() => 24));
});

test("чего у системы нет, того нет в форме: категорий в домене — нет выбора, возможности — нет флажка", async ({
  page,
  openApp,
  stand,
}) => {
  await without(page, "bookmarkConfidential");
  await openApp(`#node=${CAMERA}&tab=view`);
  await openForm(page);
  await expect(chip(page, "Кража")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Конфиденциальная закладка" })).toHaveCount(0);
  const none = Object.fromEntries(Object.keys(await categoriesOf(stand.url)).map((id) => [id, null]));
  await setBookmarks(stand.url, { categories: none });
  await expect(page.getByRole("group", { name: "Категории" })).toHaveCount(0);
  await expect(add(page)).toBeDisabled();
});

test("много категорий: в форме — список с поиском, в «Опциях» — поиск и страницы", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const many = Object.fromEntries(
    Array.from({ length: 60 }, (_, i) => [crypto.randomUUID(), { name: `Причина ${String(i + 1).padStart(2, "0")}` }]),
  );
  await setBookmarks(stand.url, { categories: many });
  await openForm(page);
  const pick = main(page).getByRole("combobox", { name: "Категории" });
  await expect(pick).toBeVisible();
  await pick.selectOption({ label: "Причина 42" });
  const chosen = page.getByRole("button", { name: "Убрать категорию «Причина 42»" });
  await expect(chosen).toBeVisible();
  await expect(pick.locator("option", { hasText: "Причина 42" })).toHaveCount(0);
  await chosen.click();
  await expect(chosen).toHaveCount(0);

  await page.goto(`${page.url().split("#")[0] ?? ""}#opt=marks`);
  await expect(main(page).getByText(/^Показано: 1–\d+ из 64 категорий/)).toBeVisible();
  await main(page).getByPlaceholder("Найти категорию").fill("причина 42");
  await expect(field(page, "Причина 42")).toBeVisible();
  await expect(field(page, "Причина 41")).toHaveCount(0);
});

test("домен без связи: категории видно, изменить нельзя; нет категорий — так и сказано", async ({
  page,
  openApp,
  stand,
}) => {
  const lost = (await domainsOf(stand.url)).find((d) => !isOnline(d));
  if (!lost) throw new Error("В наборе нет домена без связи");
  // Сервер менять такой домен не даёт: категории добавляем в его ответ
  let categories: NonNullable<Bookmarks["categories"]> = { a: { name: "Авария" }, b: { name: "Возгорание" } };
  await page.route(/^[^?]*:\d+\/units(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const answer = await route.fetch();
    const body = (await answer.json()) as { items?: { uid: string; properties: Saved }[] };
    for (const d of body.items ?? []) if (d.uid === lost.uid) d.properties.bookmarks = { categories };
    return route.fulfill({ response: answer, json: body });
  });
  await openApp("#opt=marks");
  await main(page).getByLabel("Категории домена").selectOption(lost.uid);
  await expect(main(page).getByText("Авария", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Возгорание", { exact: true })).toBeVisible();
  await expect(page.locator(".bm-card").getByRole("textbox", { name: /^Название/ })).toHaveCount(0);
  await expect(page.locator(".bm-card").getByRole("button", { name: /^Удалить категорию/ })).toHaveCount(0);
  categories = {};
  await page.reload();
  await main(page).getByLabel("Категории домена").selectOption(lost.uid);
  await expect(newName(page)).toHaveCount(0);
  await expect(main(page).getByText("Категорий нет", { exact: true })).toBeVisible();
});

/** План всех правок вкладки: его открывают из карточки другого объекта. */
async function openTabPlan(page: Page) {
  await page.evaluate(`location.hash = "#node=${CAMERA}&tab=view"`);
  await foot(page).getByRole("button", { name: "Показать все правки" }).click();
  return page.getByRole("dialog").filter({ hasText: "Все правки вкладки" });
}
/** Категорию правит другой администратор. */
const setCategory = async (url: string, id: string, value: object | null) =>
  setBookmarks(url, { categories: { [id]: value } });

test("ту же категорию переименовал другой администратор: и план «Опций», и общий план называют оба названия", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=marks");
  const police = await idOf(stand.url, "Для полиции");
  await field(page, "Для полиции").fill("Для следствия");
  await setCategory(stand.url, police, { name: "Для суда" });
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  const own = planOf(page).getByRole("row").filter({ hasText: "Для суда" });
  await expect(own).toContainText("название категории «Для полиции»");
  await expect(own).toContainText("Для следствия");
  await page.keyboard.press("Escape");

  const plan = await openTabPlan(page);
  const both = plan.getByRole("row").filter({ hasText: "Для следствия" });
  await expect(both).toContainText("Закладки: категория");
  await expect(both).toContainText("Для суда");
  await expect(both, "код категории человеку ничего не говорит").not.toContainText(police);
  // Общий план только показывает: выбирают в плане раздела
  await page.keyboard.press("Escape");
  await page.evaluate('location.hash = "#opt=marks"');
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  await own.getByRole("button", { name: "Взять с сервера" }).click();
  await expect(foot(page)).toBeHidden();
  await expect(field(page, "Для суда")).toBeVisible();
  expect(await names(stand.url)).toContain("Для суда");
});

test("общий план: чужое удаление категории — «Нет в списке», наибольшая длина — в часах", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=marks");
  const police = await idOf(stand.url, "Для полиции");
  await field(page, "Для полиции").fill("Для следствия");
  await main(page).getByLabel("Наибольшая длина", { exact: true }).fill("24");
  await main(page).getByLabel("Наибольшая длина", { exact: true }).press("Enter");
  await setBookmarks(stand.url, { maxHours: 12, categories: { [police]: null } });
  const plan = await openTabPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: "Для следствия" })).toContainText("Нет в списке");
  await expect(plan.getByRole("row").filter({ hasText: "12 ч" })).toContainText("24 ч");
});

test("из плана убрали удаление, и название снова занято: отказ называет категорию и причину, а после правки исчезает", async ({
  page,
  openApp,
}) => {
  await openApp("#opt=marks");
  await drop(page, "Кража").click();
  await field(page, "Для полиции").fill("Кража");
  const plan = await openPlan(page);
  await plan.getByRole("button", { name: /^Убрать из плана: .*категория «Кража»/ }).click();
  const refused = plan.getByRole("alert");
  await expect(refused).toContainText("категория «Кража»: Категория с таким названием уже есть");
  await expect(plan.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await plan.getByRole("button", { name: "Назад" }).click();
  await expect(wrong(page)).toHaveText("Категория с таким названием уже есть");
  await drop(page, "Кража").click();
  await expect(wrong(page)).toHaveCount(0);
});

test("переименовали и удалили: в плане одно удаление; снятая строка плана возвращает прежнее название", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=marks");
  const before = await categoriesOf(stand.url);
  await field(page, "Для полиции").fill("Для следствия");
  await drop(page, "Для полиции").click();
  await field(page, "Кража").fill("Хищение");
  const plan = await openPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: "Для полиции" })).toHaveCount(1);
  await expect(plan.getByRole("row").filter({ hasText: "Для следствия" })).toHaveCount(0);
  await plan.getByRole("button", { name: "Убрать из плана: Закладки: категория «Для полиции»" }).click();
  await clickApply(plan.getByRole("button", { name: "Применить (1)" }));
  await expect(foot(page)).toBeHidden();
  const police = Object.entries(before).find(([, c]) => c.name === "Для полиции")?.[0] ?? "";
  expect((await categoriesOf(stand.url))[police]?.name).toBe("Для полиции");
  expect(await names(stand.url)).toContain("Хищение");
});

/** Настройки домена меняют, когда закладка уже уходит на сервер: форма о них ещё не знает. */
const lateChange = (page: Page, change: () => Promise<void>) =>
  page.route(
    `**/units/${CAMERA}/bookmarks`,
    async (route) => {
      if (route.request().method() === "POST") await change();
      await route.continue();
    },
    { times: 1 },
  );

test("предел уменьшили, пока закладка уходила: форма называет новый предел", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await openForm(page);
  await page.getByRole("textbox", { name: "Комментарий" }).fill("Погрузка");
  await main(page).getByLabel("Тип закладки").selectOption({ label: "Отрезок" });
  await main(page).getByLabel("Длина", { exact: true }).fill("2");
  await main(page).getByLabel("Единица длины").selectOption({ label: "ч" });
  await lateChange(page, () => setBookmarks(stand.url, { maxHours: 1 }));
  await add(page).click();
  await expect(main(page).getByRole("alert")).toHaveText(
    "Наибольшая длина закладки в этом домене — 1 ч. Уменьшить длину.",
  );
  await expect(page.getByRole("textbox", { name: "Комментарий" })).toHaveValue("Погрузка");
});

test("категорию удалили, пока закладка уходила: форма говорит об этом, закладку добавляют ещё раз", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await openForm(page);
  await page.getByRole("textbox", { name: "Комментарий" }).fill("Вынесли коробку");
  await chip(page, "Кража").click();
  const theft = await idOf(stand.url, "Кража");
  await lateChange(page, () => setCategory(stand.url, theft, null));
  await add(page).click();
  await expect(main(page).getByRole("alert")).toHaveText(
    "Категории «Кража» в этом домене уже нет. Проверить категории и добавить закладку ещё раз.",
  );
  await expect(chip(page, "Кража")).toHaveCount(0);
  await add(page).click();
  await expect(row(page, "Вынесли коробку")).toBeVisible();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
});

interface Role {
  id: string;
  name: string;
  global: { feat: string[] };
  kindAccess: Record<string, string>;
  folderAccess: Record<string, Record<string, string>>;
  spread?: unknown;
}
const post = async (url: string, body: object) => {
  const answer = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(answer.ok, url).toBe(true);
};
/** Роль «Пусконаладчик»: камеры — полный доступ, функции — эти. */
async function setRole(url: string, feat: string[]) {
  await post(`${url}/test/act-as`, { login: "root" });
  const { version, roles } = (await (await fetch(`${url}/access`)).json()) as { version: string; roles: Role[] };
  const role = roles.find((r) => r.name === "Пусконаладчик");
  if (!role) throw new Error("В наборе нет роли «Пусконаладчик»");
  const value = structuredClone(role);
  delete value.spread;
  value.global.feat = ["WEB_UI_LOGIN", "DEVICES_SETUP", ...feat];
  value.kindAccess["cam"] = "FULL";
  for (const f of Object.values(value.folderAccess)) if (f["cam"]) f["cam"] = "FULL";
  const changes = [{ kind: "role", op: "set", id: role.id, value }];
  await post(`${url}/access/apply`, { version, changes, history: [], cellHistory: [] });
  await post(`${url}/test/act-as`, { login: "commissioning" });
}

test("функция роли «Конфиденциальные закладки»: есть — флажок и закладка с замком, нет — ни того, ни другого", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const secret = (await marksOf(stand.url)).find((m) => m.confidential);
  if (!secret) throw new Error("В наборе нет конфиденциальной закладки");
  const flag = page.getByRole("checkbox", { name: "Конфиденциальная закладка" });
  await setRole(stand.url, ["CONFIDENTIAL_BOOKMARKS"]);
  await page.reload();
  await openForm(page);
  await expect(flag).toBeVisible();
  await expect(row(page, secret.note)).toBeVisible();

  await setRole(stand.url, []);
  await page.reload();
  await openForm(page);
  await expect(chip(page, "Кража")).toBeVisible();
  await expect(flag).toHaveCount(0);
  await expect(row(page, "Проверить замок на воротах")).toBeVisible();
  await expect(row(page, secret.note)).toHaveCount(0);
});

test("закладка без комментария, единственную категорию удалили: в списке — «Без комментария»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await openForm(page);
  await chip(page, "Кража").click();
  await add(page).click();
  await expect(chip(page, "Кража")).toHaveAttribute("aria-pressed", "false");
  await expect(row(page, "Без комментария")).toHaveCount(0);
  await setCategory(stand.url, await idOf(stand.url, "Кража"), null);
  const line = row(page, "Без комментария");
  await expect(line).toHaveCount(1);
  await line.getByRole("button", { name: "Экспорт", exact: true }).click();
  await expect(main(page).getByText(/закладка «Без комментария»/)).toBeVisible();
  await expect(main(page).getByLabel("Комментарий", { exact: true })).toHaveValue("");
});

test("клавиатура: после удаления новой категории фокус — в поле новой, после «Убрать» в форме — в списке", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=marks");
  await newName(page).fill("Драка");
  await newName(page).press("Enter");
  await drop(page, "Драка").press("Enter");
  await expect(newName(page)).toBeFocused();
  await drop(page, "Кража").press("Enter");
  await expect(main(page).getByRole("button", { name: "Вернуть", exact: true })).toBeFocused();

  const many = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [crypto.randomUUID(), { name: `Причина ${i}` }]));
  await setBookmarks(stand.url, { categories: many });
  await page.evaluate(`location.hash = "#node=${CAMERA}&tab=view"`);
  await openForm(page);
  const pick = main(page).getByRole("combobox", { name: "Категории" });
  await pick.selectOption({ label: "Причина 3" });
  await page.getByRole("button", { name: "Убрать категорию «Причина 3»" }).press("Enter");
  await expect(pick).toBeFocused();
});
