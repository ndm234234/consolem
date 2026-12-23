import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, onPageError, test } from "../stand.ts";

// Год в поле даты и времени пишут по цифре: после первой поле уже отдаёт «0002-12-20T09:00». Консоль не падает,
// кнопка ждёт целого года
test.use({ ui: "new" });
const HALF = "0002-12-20T09:00";
const id = (n: number) => `${String(n)}-0000-4000-8000-000000000000`;

/** Ошибки кода: обработчик события может упасть, и экран этого не покажет. */
function errorsOf(page: Page) {
  const errors: string[] = [];
  onPageError(page, (message) => errors.push(message));
  return errors;
}
/** Кнопка неактивна, пока год в поле не дописан, и называет причину. */
async function waitsForYear(field: Locator, action: Locator, why?: string) {
  const whole = await field.inputValue();
  await expect(action).toBeEnabled();
  await field.fill(HALF);
  await expect(action).toBeDisabled();
  if (why) await expect(action).toHaveAttribute("title", why);
  await expect(field).toHaveValue(HALF);
  await field.fill(whole);
  await expect(action).toBeEnabled();
}

/** Набрать год клавишами. Год — третья часть и в «дд.мм.гггг», и в «мм/дд/гггг». */
async function typeYear(field: Locator, year: string) {
  // Не press() у поля: он заново ставит фокус, и WebKit возвращается к первой части
  const { keyboard } = field.page();
  await field.click({ position: { x: 12, y: 12 } });
  await keyboard.press("ArrowRight");
  await keyboard.press("ArrowRight");
  await keyboard.type(year);
}

test("«Приглушить» до даты: неполный год — ещё не срок", async ({ page, openApp }) => {
  const errors = errorsOf(page);
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("treeitem", { name: "Сирена по двери" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Приглушить…", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^До даты и времени/ }).click();
  const until = dialog.getByLabel("Дата и время");
  await until.fill("2099-12-20T09:00");
  await waitsForYear(until, dialog.getByRole("button", { name: "Приглушить", exact: true }));
  // Enter в «Причине» приглушает: с неполным годом — нет
  await until.fill(HALF);
  await dialog.getByLabel("Причина").press("Enter");
  await expect(dialog.getByText("Выбрать время в будущем")).toBeVisible();
  expect(errors).toEqual([]);
});

test("проверка детектора на архиве, свой период: неполный год", async ({ page, openApp }) => {
  const errors = errorsOf(page);
  await openApp(`#node=30000027-0002-4000-8000-000000000000`);
  await page
    .getByRole("region", { name: "Проверка на архиве" })
    .getByRole("button", { name: "Проверить на архиве" })
    .click();
  await page.getByRole("combobox", { name: "Период записи" }).selectOption({ label: "Свой период" });
  const run = page.getByRole("button", { name: "Начать проверку" });
  for (const side of ["Начало", "Конец"])
    await waitsForYear(page.getByLabel(side, { exact: true }), run, "Конец периода должен быть позже начала");
  expect(errors).toEqual([]);
});

test("удержание, скан архива, забор периода: неполный год", async ({ page, openApp }) => {
  const errors = errorsOf(page);
  const dialog = page.getByRole("dialog");
  const side = (name: "С" | "По") => dialog.getByLabel(name, { exact: true });
  const both = async (name: string, why: string) => {
    const action = dialog.getByRole("button", { name, exact: true });
    await waitsForYear(side("С"), action, why);
    await waitsForYear(side("По"), action, why);
    return action;
  };
  /** Конец не позже начала — та же кнопка и та же причина. */
  const ordered = async (name: string, why: string) => {
    const action = await both(name, why);
    await side("По").fill(await side("С").inputValue());
    await expect(action).toBeDisabled();
    await expect(action).toHaveAttribute("title", why);
  };
  await openApp(`#node=${id(30000013)}&tab=view`);
  const panel = page.getByRole("region", { name: "События и действия" });
  await panel.getByRole("tab", { name: "Удержания" }).click();
  await panel.getByRole("button", { name: "Удержать показанное" }).click();
  await ordered("Удержать", "Конец позже начала");

  await openApp(`#node=${id(30000013)}&tab=rec`);
  const scans = page.getByRole("region", { name: "Скан архива" });
  await scans.getByRole("button", { name: "Скан", exact: true }).click();
  await both("Запустить", "Указать начало и конец отрезка");

  // «Переговорная»: второе хранилище забирает записи из первого
  await openApp(`#node=${id(30000043)}&tab=rec`);
  await page.getByLabel("Когда забирать").selectOption({ label: "По запросу" });
  await page.getByRole("button", { name: "Забрать период…" }).click();
  await ordered("Забрать", "Конец периода должен быть позже начала.");

  await openApp(`#node=${id(30000029)}&tab=rep`);
  await page.getByRole("button", { name: "Забрать период…" }).click();
  await ordered("Забрать", "Конец периода должен быть позже начала.");
  // Enter в этом окне — кнопка действия
  await side("По").fill(HALF);
  await side("По").press("Enter");
  await expect(dialog).toBeVisible();
  expect(errors).toEqual([]);
});

test("«Забрать записи из другого хранилища»: год пишут по цифре, в правиле — целый", async ({
  page,
  openApp,
  stand,
}) => {
  const errors = errorsOf(page);
  await openApp(`#node=${id(50000001)}&tab=arch`);
  await page.getByRole("main").getByRole("button", { name: "Копировать все записи ночью" }).click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await wizard.getByRole("radio", { name: /С нуля/ }).check();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  const from = page.getByLabel("С", { exact: true });
  await from.fill("2025-12-20T09:00");
  await from.fill(HALF);
  await expect(from).toHaveValue(HALF);
  // Ушли из поля, не дописав год: поле показывает то, что в правиле
  await from.blur();
  await expect(from).toHaveValue("2025-12-20T09:00");
  await typeYear(from, "2026");
  await expect(from).toHaveValue("2026-12-20T09:00");
  await page.getByLabel("Куда копировать *").selectOption({ index: 1 });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  const { items } = (await (await fetch(`${stand.url}/rules`)).json()) as {
    items: { steps: { params?: { from?: string } }[] }[];
  };
  const saved = items.flatMap((r) => r.steps.map((s) => s.params?.from ?? "")).filter((at) => at.startsWith("20"));
  expect(saved).toEqual([expect.stringMatching(/^2026-12-20T/)]);
  expect(errors).toEqual([]);
});

const openRule = (page: Page, name: RegExp) => page.getByRole("treeitem", { name }).first().click();
async function openSchedules(page: Page) {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await openRule(page, /^Расписания/);
}

test("отдельные даты расписания: год пишут по цифре, строки стоят на месте", async ({ page, openApp, stand }) => {
  const errors = errorsOf(page);
  await openApp();
  await openSchedules(page);

  // Две даты: 14 и 15 ноября 2026. В форме строки стоят на месте, по порядку даты встают при сохранении
  await openRule(page, /Ярмарка на парковке/);
  const [first, second] = [page.getByLabel("Дата 1"), page.getByLabel("Дата 2")];
  await second.fill("0202-11-15");
  await expect(second).toHaveValue("0202-11-15");
  await second.blur();
  await expect(second).toHaveValue("2026-11-15");
  await second.fill("2026-11-02");
  await second.blur();
  await expect(first).toHaveValue("2026-11-14");
  await typeYear(first, "2027");
  await expect(first).toHaveValue("2027-11-14");
  await expect(second).toHaveValue("2026-11-02");
  // Щелчок по «Убрать» сразу после правки даты убирает эту дату, а не соседнюю
  await page.getByRole("button", { name: "Дата", exact: true }).click();
  const third = page.getByLabel("Дата 3");
  await expect(third).toHaveValue("2027-11-15");
  await third.fill("2026-01-05");
  await page.getByRole("button", { name: "Убрать дату", exact: true }).nth(2).click();
  await expect(third).toHaveCount(0);
  await expect(first).toHaveValue("2027-11-14");
  // Интервал меняют у той же строки, хотя по порядку она вторая
  await page.getByLabel("14 ноя: начало интервала 1").fill("08:00");
  await page.getByRole("main").getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByText("Расписание «Ярмарка на парковке»: сохранено")).toBeVisible();
  const fair = async () => {
    const { items } = (await (await fetch(`${stand.url}/schedules`)).json()) as {
      items: { name: string; dates: { date: string; intervals: string[][] }[] }[];
    };
    return items.find((s) => s.name === "Ярмарка на парковке")?.dates.map((d) => [d.date, d.intervals[0]?.[0]]);
  };
  expect(await fair()).toEqual([
    ["2026-11-02", "09:00"],
    ["2027-11-14", "08:00"],
  ]);
  await expect(first).toHaveValue("2026-11-02");
  await expect(page.getByRole("button", { name: "Отменить изменения", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(first).toHaveValue("2026-11-14");
  expect(await fair()).toEqual([
    ["2026-11-14", "09:00"],
    ["2026-11-15", "09:00"],
  ]);
  expect(errors).toEqual([]);
});

test("цикл, срок действия, особые дни: год пишут по цифре", async ({ page, openApp, stand }) => {
  const errors = errorsOf(page);
  await openApp();
  await openSchedules(page);
  await openRule(page, /Охрана: сутки через трое/);
  const start = page.getByLabel("День 1 цикла");
  await typeYear(start, "2025");
  await expect(start).toHaveValue("2025-10-01");
  const since = page.getByLabel("Действует с");
  await since.fill("2026-12-20");
  await since.fill("0202-12-20");
  await expect(since).toHaveValue("0202-12-20");
  await since.blur();
  await expect(since).toHaveValue("2026-12-20");
  await page.getByRole("main").getByRole("button", { name: "Отменить изменения", exact: true }).click();

  await openRule(page, /Особые дни/);
  const groups = async () => (await fetch(`${stand.url}/day-groups`)).json();
  const before = await groups();
  for (const [name, was] of [
    ["С", "2026-01-01"],
    ["По", "2026-01-08"],
  ] as const) {
    const day = page.getByRole("main").getByLabel(name, { exact: true }).first();
    await day.fill(`0202${was.slice(4)}`);
    await day.blur();
    await expect(day).toHaveValue(was);
  }
  expect(await groups()).toEqual(before);
  expect(errors).toEqual([]);
});
