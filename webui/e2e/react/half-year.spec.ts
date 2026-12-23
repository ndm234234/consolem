import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Год в поле даты и времени пишут по цифре: после первой поле уже отдаёт «0002-12-20T09:00». Консоль не падает,
// кнопка ждёт целого года
test.use({ ui: "new" });
const HALF = "0002-12-20T09:00";
const id = (n: number) => `${String(n)}-0000-4000-8000-000000000000`;

/** Ошибки кода: обработчик события может упасть, и экран этого не покажет. */
function errorsOf(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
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
  // Клавишами: год — третья часть и в «дд.мм.гггг», и в «мм/дд/гггг»
  await from.click({ position: { x: 12, y: 12 } });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("2026");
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
