import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 177: параметры команды единицы СКУД (F251) и поля события «Единица СКУД» (F265)
test.use({ ui: "new" });

interface Step {
  action: string;
  target: { include: { uid: string }[]; fromEvent?: boolean } | null;
  params: Record<string, unknown>;
}
interface Trigger {
  event: string;
  match: Record<string, unknown>;
}
interface Rule {
  name: string;
  steps: Step[];
  triggers: Trigger[];
}
const rulesOf = async (url: string) => ((await (await fetch(`${url}/rules`)).json()) as { items: Rule[] }).items;

async function newRule(page: Page) {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByRole("radio", { name: "Выключено" }).click();
}
async function pickUnit(page: Page, scope: Locator, name: string) {
  await scope
    .getByRole("button", { name: /^Выбрать/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Поиск областей и устройств" }).fill(name);
  await page
    .getByRole("checkbox", { name: new RegExp(`^${name}`) })
    .first()
    .click();
  await page.getByRole("button", { name: "Готово" }).click();
}
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
}
const step = (page: Page) => page.getByRole("group", { name: "Действие 1", exact: true });

test("другая цель шага: команда прежней цели уходит, список просит выбрать заново", async ({ page, openApp }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда единицы СКУД" });
  // Цели ещё нет: команду вводят текстом (проход за человека: текст оставался после выбора замка)
  await step(page).getByRole("textbox", { name: "Команда", exact: true }).fill("откр");
  await pickUnit(page, step(page), "Замок 1");
  const command = step(page).getByRole("combobox", { name: "Команда", exact: true });
  await expect(command).toHaveValue("");
  await expect(page.getByRole("main")).not.toContainText("откр");
  await command.selectOption({ label: "Открыть" });
  await expect(step(page).getByRole("spinbutton", { name: "Время открытия, с" })).toBeVisible();
});

test("команда «Открыть» у замка: поле параметра по описанию, значение уходит в parameters", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда единицы СКУД" });
  await pickUnit(page, step(page), "Замок 1");
  await step(page).getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Открыть" });
  const time = step(page).getByRole("spinbutton", { name: "Время открытия, с" });
  await expect(time).toHaveAccessibleDescription(/От 1 до 60/);
  await time.fill("0");
  await time.blur();
  await expect(step(page).getByText("Введите число от 1 до 60.")).toBeVisible();
  await time.fill("5");
  await expect(step(page).getByText("Введите число от 1 до 60.")).toHaveCount(0);
  // Другая команда — другие параметры
  await step(page).getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Закрыть" });
  await expect(step(page).getByRole("spinbutton", { name: "Время открытия, с" })).toHaveCount(0);
  await step(page).getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Открыть" });
  await expect(step(page).getByRole("spinbutton", { name: "Время открытия, с" })).toHaveValue("");
  await step(page).getByRole("spinbutton", { name: "Время открытия, с" }).fill("5");
  await expect(page.getByRole("main")).toContainText("Время открытия, с: 5");
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.name === "Новое правило");
  expect(rule?.steps[0]?.params).toMatchObject({ operation: "open", parameters: { time: 5 } });
});

test("команда «Тревога» у системы СКУД: система — цель шага", async ({ page, openApp, stand }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда единицы СКУД" });
  await pickUnit(page, step(page), "Эмулятор СКУД");
  const command = step(page).getByRole("combobox", { name: "Команда", exact: true });
  await expect(command.locator("option")).toContainText(["Тревога", "Сбросить тревогу"]);
  await command.selectOption({ label: "Тревога" });
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.name === "Новое правило");
  expect(rule?.steps[0]?.params).toMatchObject({ operation: "alarm" });
  expect(rule?.steps[0]?.target?.include).toHaveLength(1);
});

test("событие «Единица СКУД»: шаблон, фаза и деталь шаблона уходят в match", async ({ page, openApp, stand }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Единица СКУД: событие" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  const main = page.getByRole("main");
  await expect(main.getByText("Выберите шаблон, чтобы уточнить детали события.")).toBeVisible();
  await pickUnit(page, main, "Эмулятор СКУД");
  const template = main.getByRole("combobox", { name: "Шаблон", exact: true });
  await expect(template.locator("option:checked")).toHaveText("Любой шаблон");
  const door = await template
    .locator("option")
    .filter({ hasText: /^Дверь/ })
    .first()
    .getAttribute("value");
  await template.selectOption(door ?? "");
  await expect(main.getByText("Выберите шаблон, чтобы уточнить детали события.")).toHaveCount(0);
  await main.getByRole("combobox", { name: "Фаза", exact: true }).selectOption({ label: "Началось" });
  await main.getByRole("combobox", { name: "Как сравнить: Номер карты" }).selectOption({ label: "содержит" });
  await main.getByRole("textbox", { name: "Номер карты", exact: true }).fill("0042");
  await main.getByRole("textbox", { name: "Номер карты", exact: true }).blur();
  await expect(main).toContainText("Шаблон: Дверь с замком");
  // План называет каждую деталь своей фразой
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText("Номер карты содержит 0042");
  await expect(plan).toContainText("Фаза: Началось");
  await plan.getByRole("button", { name: "Назад" }).click();
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.triggers.some((x) => x.event === "unit"));
  expect(rule?.triggers[0]?.event).toBe("unit");
  const match = rule?.triggers[0]?.match ?? {};
  expect(match["model"]).toEqual(expect.any(String));
  expect(match).toMatchObject({ phase: "began", card: { contains: ["0042"] } });
});

test("действие на устройстве из события: команды и параметры — у единиц цели события", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Единица СКУД: событие" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда единицы СКУД" });
  // Цели события нет: команду вводят текстом, подсказка говорит, что делать
  await expect(step(page).getByRole("textbox", { name: "Команда", exact: true })).toBeVisible();
  await expect(step(page).getByText("Выберите устройство в событии правила, чтобы увидеть его команды.")).toBeVisible();
  await pickUnit(page, page.getByRole("main"), "Замок 1");
  const command = step(page).getByRole("combobox", { name: "Команда", exact: true });
  await command.selectOption({ label: "Открыть" });
  await step(page).getByRole("spinbutton", { name: "Время открытия, с" }).fill("5");
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.triggers.some((x) => x.event === "unit"));
  expect(rule?.steps[0]?.target?.fromEvent).toBe(true);
  expect(rule?.steps[0]?.params).toMatchObject({ operation: "open", parameters: { time: 5 } });
});

test("действие на устройстве из события: цель события — система и шаблон, команды — у единиц шаблона", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Единица СКУД: событие" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда единицы СКУД" });
  const main = page.getByRole("main");
  await pickUnit(page, main, "Эмулятор СКУД");
  const template = main.getByRole("combobox", { name: "Шаблон", exact: true });
  const door = await template
    .locator("option")
    .filter({ hasText: /^Дверь с замком/ })
    .first()
    .getAttribute("value");
  await template.selectOption(door ?? "");
  const command = step(page).getByRole("combobox", { name: "Команда", exact: true });
  await expect(command.locator("option")).toContainText(["Открыть", "Закрыть", "Заблокировать"]);
  await expect(command.locator("option", { hasText: "Тревога" })).toHaveCount(0);
  await command.selectOption({ label: "Открыть" });
  await step(page).getByRole("spinbutton", { name: "Время открытия, с" }).fill("5");
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.triggers.some((x) => x.event === "unit"));
  expect(rule?.triggers[0]?.match["model"]).toBe(door);
  expect(rule?.steps[0]?.target?.fromEvent).toBe(true);
  expect(rule?.steps[0]?.params).toMatchObject({ operation: "open", parameters: { time: 5 } });
});
