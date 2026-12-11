import type { Page } from "@playwright/test";
import { expect, notYet, test } from "../stand.ts";

// Мастер «Добавить детекторы» из прототипа 152: группы видов по задаче со столбцом групп, поиск по синонимам,
// описания видов; действие правила по виду детектора; правило по событию other — после детекторов и только от нового
// детектора; область запрещённого направления подписана; правило словами на «Проверке»
const GLAV = "30000013-0000-4000-8000-000000000000";
const GATE = "30000121-0000-4000-8000-000000000000";

interface Unit {
  uid: string;
  name: string;
  parentId?: string;
  properties: Record<string, unknown>;
}
interface Rule {
  id: string;
  name: string;
  triggers: { event: string; match: Record<string, unknown>; target: { include: { uid: string }[] } }[];
  steps: { action?: string }[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;

const box = (page: Page) => page.locator(".dc-box");
const kind = (page: Page, name: string) =>
  box(page).locator(
    `xpath=.//*[contains(concat(' ', normalize-space(@class), ' '), ' cp-det ')]` +
      `[.//*[contains(@class, 'cp-det-nm')][normalize-space(text()[1]) = '${name}']]`,
  );
const pick = (page: Page, name: string) => kind(page, name).getByRole("radio").check();
const about = (page: Page, name: string) => kind(page, name).locator("small");
const groups = (page: Page) => box(page).getByRole("navigation", { name: "Группы видов" });
const group = (page: Page, name: RegExp) => groups(page).getByRole("button", { name });
/** Заголовки видимых групп. */
const heads = (page: Page) => box(page).locator(".dc-glist .dc-sec:visible");
const step = (page: Page) => box(page).locator(".dc-st.on");
async function next(page: Page) {
  const was = (await step(page).textContent()) ?? "";
  await expect(async () => {
    if ((await step(page).textContent()) === was)
      await box(page).getByRole("button", { name: "Далее" }).click({ timeout: 1000 });
    await expect(step(page)).not.toHaveText(was, { timeout: 1000 });
  }).toPass();
}
const back = (page: Page) => box(page).getByRole("button", { name: "Назад" }).click();
const find = (page: Page) => box(page).getByPlaceholder("Найти вид детектора…");
const option = (page: Page, name: RegExp) => box(page).getByRole("radio", { name });

async function openOne(page: Page, openApp: (q?: string) => Promise<void>, uid: string) {
  await openApp(`#node=${uid}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await expect(box(page)).toBeVisible();
  // Мастер прочёл, что умеют камеры: есть группа встроенных
  await expect(group(page, /^Встроенные в камеру/)).toBeVisible({ timeout: 15_000 });
}

test("группы видов: столбец групп, счёт, описания, поиск по синонимам", async ({ page, openApp }) => {
  await openOne(page, openApp, GLAV);
  await test.step("столбец групп: «Все виды» первым, у групп — число видов", async () => {
    const names = (await groups(page).getByRole("button").allTextContents()).map((s) => s.replace(/\d+$/, ""));
    expect(names).toEqual([
      "Все виды",
      "Движение и линии",
      "Люди и поведение",
      "Предметы",
      "Лица и номера",
      "Подсчёт",
      "Огонь, вода и звук",
      "Камера и оператор",
      "Встроенные в камеру",
      "Другие",
    ]);
    await expect(group(page, /^Движение и линии/)).toHaveText(/4$/);
    await expect(group(page, /^Все виды/)).toHaveAttribute("aria-pressed", "true");
    await expect(heads(page).first()).toHaveText(/^Движение и линии\s*4/);
  });
  await test.step("описания видов; «Пересечение линии» называет соседний вид", async () => {
    await expect(about(page, "Движение")).toContainText("Детектор сработает, когда в зоне что-то движется.");
    await expect(about(page, "Пересечение линии")).toContainText(
      "Чтобы найти объект, который идёт в запрещённую сторону, выбрать «Движение в запрещённом направлении VI».",
    );
    await expect(about(page, "Детектор остановившегося объекта")).toContainText(
      "Детектор сработает, когда объект стоит в зоне дольше заданного времени.",
    );
    // Порядок в группе — по задаче: частые виды первыми
    await expect(
      box(page)
        .locator(".dc-g", { has: page.locator(".dc-sec", { hasText: "Движение и линии" }) })
        .locator(".cp-det-nm"),
    ).toHaveCount(4);
  });
  await test.step("щелчок по группе показывает только её", async () => {
    await group(page, /^Предметы/).click();
    await expect(group(page, /^Предметы/)).toHaveAttribute("aria-pressed", "true");
    await expect(heads(page)).toHaveCount(1);
    await expect(heads(page)).toHaveText(/^Предметы\s*5/);
    await group(page, /^Все виды/).click();
    await expect(heads(page).first()).toHaveText(/^Движение и линии/);
  });
  await test.step("поиск по синонимам: «встречное», «fight»; пустые группы скрыты", async () => {
    await find(page).fill("встречное");
    await expect(box(page).locator(".dc-glist .cp-det:visible")).toHaveCount(1);
    await expect(kind(page, "Движение в запрещённом направлении VI")).toBeVisible();
    await expect(groups(page).getByRole("button")).toHaveText([/^Все виды\s*1$/, /^Движение и линии\s*1$/]);
    await find(page).fill("fight");
    await expect(kind(page, "Детектор драки")).toBeVisible();
    await expect(heads(page)).toHaveText([/^Люди и поведение\s*1/]);
    await find(page).fill("пожар");
    await expect(kind(page, "Детектор дыма и огня")).toBeVisible();
    await find(page).fill("ыыыыы");
    await expect(box(page).getByText("Ничего не найдено")).toBeVisible();
    await expect(box(page).locator(".dc-glist .cp-det:visible")).toHaveCount(0);
    await find(page).fill("");
    await expect(box(page).getByText("Ничего не найдено")).toBeHidden();
  });
});

test("действие правила по виду детектора; правка человека остаётся", async ({ page, openApp }) => {
  await openOne(page, openApp, GLAV);
  await pick(page, "Детектор драки");
  await next(page);
  await next(page);
  await expect(step(page)).toContainText("Правило");
  await expect(option(page, /^Записывать и поднять тревогу/)).toBeChecked();
  await expect(
    box(page).getByText(
      "Консоль выбрала это действие по виду детектора. «Детектор драки» сообщает о тревожном событии.",
    ),
  ).toBeVisible();
  await test.step("«Проверка»: правило словами и «Изменить» у заголовка", async () => {
    await next(page);
    await expect(
      box(page).getByText(
        "Когда детектор сработает, сервер запишет видео с этой камеры на 10 минут и покажет тревогу оператору.",
      ),
    ).toBeVisible();
    await expect(box(page).getByText("Консоль создаст это правило вместе с детекторами.")).toBeVisible();
    await box(page).getByRole("button", { name: "Изменить", exact: true }).click();
    await expect(step(page)).toContainText("Правило");
  });
  await test.step("смена вида меняет действие, пока правило не трогали", async () => {
    await back(page);
    await back(page);
    await pick(page, "Детектор очереди");
    await next(page);
    await next(page);
    await expect(option(page, /^Записывать видео/)).toBeChecked();
    await expect(box(page).getByText("Консоль выбрала это действие по виду детектора.", { exact: true })).toBeVisible();
  });
  await test.step("правило, которое человек менял, смена вида не сбрасывает", async () => {
    await box(page).getByLabel("Сколько записывать").selectOption({ label: "30 минут" });
    await expect(box(page).getByText("Консоль выбрала это действие по виду детектора.")).toBeHidden();
    await back(page);
    await back(page);
    await pick(page, "Детектор драки");
    await next(page);
    await next(page);
    await expect(option(page, /^Записывать видео/)).toBeChecked();
    await next(page);
    await expect(
      box(page).getByText("Когда детектор сработает, сервер запишет видео с этой камеры на 30 минут."),
    ).toBeVisible();
  });
  await test.step("«Ничего не делать» — словами", async () => {
    await box(page).getByRole("button", { name: "Изменить", exact: true }).click();
    await option(page, /^Ничего не делать/).check();
    await next(page);
    await expect(box(page).getByText("Без правила. Сервер запишет событие только в журнал.")).toBeVisible();
  });
});

test("запрещённое направление: правило — после детектора и только от нового детектора", async ({
  page,
  openApp,
  stand,
}) => {
  const before = (await read<{ items: Rule[] }>(`${stand.url}/rules`)).items.map((r) => r.id);
  await openOne(page, openApp, GATE);
  await pick(page, "Движение в запрещённом направлении VI");
  await next(page);
  await next(page);
  await test.step("«Правило»: событие названо видом и «новый детектор», действие — тревога", async () => {
    await expect(
      box(page).getByText("Детектор: движение в запрещённом направлении VI · Ворота №1 · новый детектор"),
    ).toBeVisible();
    await expect(option(page, /^Записывать и поднять тревогу/)).toBeChecked();
  });
  await next(page);
  await expect(
    box(page).getByText("Консоль создаст правило после детекторов. Правило будет слушать только новые детекторы."),
  ).toBeVisible();
  await box(page)
    .getByRole("button", { name: /^Создать 1 детектор/ })
    .click();
  await expect(box(page)).toBeHidden();
  const made = async () =>
    (await read<{ items: Unit[] }>(`${stand.url}/units?parentId=${GATE}`)).items.find(
      (u) => u.properties["analyticsKind"] === "wrongDirection",
    );
  await expect.poll(made, { timeout: 15_000 }).toBeTruthy();
  const det = await made();
  const fresh = async () =>
    (await read<{ items: Rule[] }>(`${stand.url}/rules`)).items.filter((r) => !before.includes(r.id));
  await expect.poll(async () => (await fresh()).length, { timeout: 15_000 }).toBe(1);
  const [rule] = await fresh();
  expect(rule?.triggers).toHaveLength(1);
  expect(rule?.triggers[0]?.event).toBe("other");
  expect(rule?.triggers[0]?.match["detector"]).toBe(det?.uid);
  expect(rule?.triggers[0]?.target.include.map((x) => x.uid)).toEqual([GATE]);
  expect(rule?.steps.map((s) => s.action)).toEqual(["record", "alarm"]);
});

test("запрещённое направление: кнопки области под подписью «Область (необязательно)»", async ({
  page,
  openApp,
}, info) => {
  // Новая: линии, направления и области запрещённого направления в мастере нет — это прототип 150 (docs/react-decisions.md, Д-9)
  notYet(info);
  await openOne(page, openApp, GATE);
  await pick(page, "Движение в запрещённом направлении VI");
  await next(page);
  const acts = box(page).locator(".dc-z-acts");
  await expect(acts.getByText("Область (необязательно)")).toBeVisible();
  await expect(acts.getByRole("button", { name: "Прямоугольник" })).toHaveAccessibleDescription(
    "Область (необязательно)",
  );
  await expect(
    box(page).getByText(
      "Область необязательна. Без области детектор смотрит весь кадр. Чтобы смотреть только часть кадра, нарисовать область: прямоугольник или полигон.",
    ),
  ).toBeVisible();
});
