import type { Page } from "@playwright/test";
import { applyOptions, domainsOf, foot, foreign, openPlan, planOf, undoOptions } from "../options-plan.ts";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

// Закладки камеры: категории и наибольшую длину задают у домена («Опции» → «Закладки»), а выбирают их в форме закладки камеры.
const CAMERA = "30000044-0000-4000-8000-000000000000";
const DOMAIN = "Домен 1";
interface Bookmarks {
  maxHours?: number;
  categories?: Record<string, { name: string }>;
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
  return { uid: domain.uid, bookmarks: (domain.properties as { bookmarks?: Bookmarks }).bookmarks ?? {} };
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
  await expect(plan.getByRole("row").filter({ hasText: "название категории" })).toContainText(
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
  await expect(foot(page)).toContainText(`Исправить названия категорий закладок: ${DOMAIN}`);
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
  await expect(planOf(page).getByRole("row").filter({ hasText: "Наибольшая длина" }).first()).toContainText("24 ч");
  await planOf(page).getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  expect((await domainOne(stand.url)).bookmarks.maxHours).toBe(24);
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

test("домен без связи: категории видно, изменить нельзя", async ({ page, openApp, stand }) => {
  await openApp("#opt=marks");
  const lost = (await domainsOf(stand.url)).find((d) => d.status?.link === "offline");
  if (!lost) throw new Error("В наборе нет домена без связи");
  await main(page).getByLabel("Категории домена").selectOption(lost.uid);
  await expect(newName(page)).toHaveCount(0);
  await expect(main(page).getByText("Категорий нет", { exact: true })).toBeVisible();
});
