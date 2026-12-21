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
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда СКУД, охраны или АСУ ТП" });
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
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда СКУД, охраны или АСУ ТП" });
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
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда СКУД, охраны или АСУ ТП" });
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
  await page.getByLabel("Добавить событие").selectOption({ label: "Событие СКУД, охраны или АСУ ТП" });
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
  await page.getByLabel("Добавить событие").selectOption({ label: "Событие СКУД, охраны или АСУ ТП" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда СКУД, охраны или АСУ ТП" });
  // Цели события нет: команду вводят текстом, подсказка говорит, что делать
  await expect(step(page).getByRole("textbox", { name: "Команда", exact: true })).toBeVisible();
  await expect(step(page).getByText("Выберите устройство в событии правила, чтобы увидеть его команды.")).toBeVisible();
  await pickUnit(page, page.getByRole("main"), "Замок 1");
  // Подсказка: кто получит команду
  await expect(
    step(page).getByText("Команду получит тот объект, у которого было событие, например открытая дверь."),
  ).toBeVisible();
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
  await page.getByLabel("Добавить событие").selectOption({ label: "Событие СКУД, охраны или АСУ ТП" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда СКУД, охраны или АСУ ТП" });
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

const ACTION = "Команда СКУД, охраны или АСУ ТП";
const EVENT = "Событие СКУД, охраны или АСУ ТП";

test("поиск: действие и событие находятся по словам СКУД, охраны и АСУ ТП, действие — в своей группе", async ({
  page,
  openApp,
}) => {
  await openApp();
  await newRule(page);
  const search = page.getByPlaceholder("Поиск в списке…");
  const actions = page.getByLabel("Добавить действие");
  for (const word of ["дверь", "замок", "открыть", "закрыть", "тревога", "охрана", "СКУД", "реле", "OPC"]) {
    await actions.click();
    await search.fill(word);
    await expect(page.locator(".cbx-o", { hasText: ACTION }).first(), word).toBeVisible();
    await page.keyboard.press("Escape");
  }
  // Своя группа, а не «Другое»
  await expect(actions.locator('optgroup[label="СКУД, охрана, АСУ ТП"] option', { hasText: ACTION })).toHaveCount(1);
  await expect(actions.locator('optgroup[label="Другое"] option', { hasText: ACTION })).toHaveCount(0);
  const events = page.getByLabel("Добавить событие");
  for (const word of ["дверь", "карта", "тег", "OPC"]) {
    await events.click();
    await search.fill(word);
    await expect(page.locator(".cbx-o", { hasText: EVENT }).first(), word).toBeVisible();
    await page.keyboard.press("Escape");
  }
});

test("пробный запуск и план называют команду и её параметры", async ({ page, openApp }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: ACTION });
  await pickUnit(page, page.getByRole("main"), "Замок 1");
  await step(page).getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Открыть" });
  await step(page).getByRole("spinbutton", { name: "Время открытия, с" }).fill("5");
  await apply(page);
  await page.getByRole("button", { name: "Пробный запуск…" }).click();
  await page.getByRole("button", { name: "Запустить пробно" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Открыть");
  await expect(dialog).toContainText("Время открытия, с: 5");
});

test("число устройств в событиях правила при выбранном шаблоне — только единицы шаблона", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: ACTION });
  const main = page.getByRole("main");
  await pickUnit(page, main, "Эмулятор СКУД");
  const template = main.getByRole("combobox", { name: "Шаблон", exact: true });
  const door = await template
    .locator("option")
    .filter({ hasText: /^Дверь с замком/ })
    .first()
    .getAttribute("value");
  await template.selectOption(door ?? "");
  await step(page).getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Открыть" });
  await step(page).getByRole("spinbutton", { name: "Время открытия, с" }).fill("5");
  await apply(page);
  // Только единицы шаблона под выбранной системой: такие же двери других систем и сама система не в счёте
  interface U {
    uid: string;
    name: string;
    parentId: string | null;
    properties: Record<string, unknown>;
  }
  const all = (
    (await (await fetch(`${stand.url}/units?kind=acfa,acfa_lock,acfa_sensor,acfa_fence&limit=1000`)).json()) as {
      items: U[];
    }
  ).items;
  const byId = new Map(all.map((u) => [u.uid, u]));
  const system = all.find((u) => u.name === "Эмулятор СКУД")?.uid;
  const under = (u: U): boolean => {
    for (let at = u.parentId, n = 0; at && n < 16; n++, at = byId.get(at)?.parentId ?? null)
      if (at === system) return true;
    return false;
  };
  const doors = all.filter((u) => u.properties["model"] === door && under(u)).length;
  const others = all.filter((u) => u.properties["model"] === door).length;
  expect(doors).toBeGreaterThan(0);
  expect(others).toBeGreaterThanOrEqual(doors);
  await expect(page.getByText(`Устройств в событиях правила: ${doors}`)).toBeVisible();
});

test("подписи событий шаблона: в списке «Событие» и в сводке — подпись, а не слово", async ({ page, openApp }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  const main = page.getByRole("main");
  await pickUnit(page, main, "Эмулятор СКУД");
  const template = main.getByRole("combobox", { name: "Шаблон", exact: true });
  const door = await template
    .locator("option")
    .filter({ hasText: /^Дверь с замком/ })
    .first()
    .getAttribute("value");
  await template.selectOption(door ?? "");
  const word = main.getByRole("combobox", { name: "Событие", exact: true });
  await expect(word.locator("option")).toContainText(["Дверь открыта", "Дверь закрыта", "Взлом двери"]);
  await word.selectOption({ label: "Дверь открыта" });
  await expect(main).toContainText("Дверь открыта");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Дверь открыта");
});

test("запись в журнал: группа «Уведомления», поиск, текст и важность из схемы", async ({ page, openApp, stand }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  const actions = page.getByLabel("Добавить действие");
  await expect(actions.locator('optgroup[label="Уведомления"] option', { hasText: "Запись в журнал" })).toHaveCount(1);
  for (const word of ["журнал", "запись", "записать", "лог"]) {
    await actions.click();
    await page.getByPlaceholder("Поиск в списке…").fill(word);
    await expect(page.locator(".cbx-o", { hasText: "Запись в журнал" }).first(), word).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await actions.selectOption({ label: "Запись в журнал" });
  await step(page).getByRole("textbox", { name: "Текст записи" }).fill("Дверь открыта: {event}");
  const level = step(page).getByRole("combobox", { name: /^Важность/ });
  await expect(level.locator("option").first()).toHaveText(/^Важность: .+ \(по умолчанию\)$/);
  await expect(level.locator("option").nth(1)).toHaveText(/^Важность: [^(]+$/);
  await level.selectOption({ index: 1 });
  const picked = await level.inputValue();
  expect(picked).not.toBe("");
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.name === "Новое правило");
  expect(rule?.steps[0]).toMatchObject({ source: "journal", action: "write", level: picked });
});

test("камера объекта из события: цель шага, сводка и тело правила", async ({ page, openApp, stand }) => {
  await setCameras(page, "all");
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: "Поднять тревогу" });
  await pickUnit(page, page.getByRole("main"), "Эмулятор СКУД");
  await step(page)
    .getByRole("button", { name: /^Выбрать|камер/i })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: /^Выбрать:/ });
  await dialog.getByRole("radio", { name: /^Камера объекта из события/ }).click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await expect(step(page).getByRole("button", { name: "Камера объекта из события" })).toBeVisible();
  await expect(
    step(page).getByText("Сервер берёт основную камеру объекта. У объекта без камеры шаг не выполняется."),
  ).toBeVisible();
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.triggers.some((x) => x.event === "unit"));
  expect(rule?.steps[0]?.target).toMatchObject({ fromEvent: true, eventRef: "cameras" });
});

test("меню оператора: кто запускает правило и кнопка «Разрешить роли…»", async ({ page, openApp, stand }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  await page.getByRole("main").getByRole("switch", { name: "В меню оператора" }).click();
  // Правила ещё нет: кнопки нет, есть фраза
  await expect(
    page.getByText("Право запускать правило из меню дают после того, как консоль создаст правило."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Разрешить роли…" })).toHaveCount(0);
  await apply(page);
  const who = page.getByText(/^Запускать вручную могут/);
  await expect(who).toBeVisible();
  await page.getByRole("button", { name: "Разрешить роли…" }).click();
  const dialog = page.getByRole("dialog");
  const role = dialog.getByRole("checkbox", { name: "Оператор", exact: true });
  await expect(dialog.getByText("Роли не выбраны: права не изменятся.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Применить" })).toBeDisabled();
  await role.check();
  await expect(dialog.getByText("Роль «Оператор»: для правила «Новое правило» — «Запуск разрешён»")).toBeVisible();
  await dialog.getByRole("button", { name: "Применить" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(who).toContainText("«Оператор»");
  const rule = (await rulesOf(stand.url)).find((r) => r.name === "Новое правило");
  expect(rule).toBeDefined();
});

test("меню оператора: никто не может запускать — предупреждение", async ({ page, openApp }) => {
  await page.route(/\/access$/, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { roles: { kindAccess: Record<string, string> }[] };
    for (const r of body.roles) r.kindAccess["macro"] = "FORBID";
    await route.fulfill({ response: answer, json: body });
  });
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  await page.getByRole("main").getByRole("switch", { name: "В меню оператора" }).click();
  await apply(page);
  await expect(page.getByText("Кроме администраторов, правило из меню оператора не запустит никто.")).toBeVisible();
});

test("вкладка «Запуски»: строка шага называет команду и параметры", async ({ page, openApp, stand }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: ACTION });
  await pickUnit(page, page.getByRole("main"), "Замок 1");
  await step(page).getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Открыть" });
  await step(page).getByRole("spinbutton", { name: "Время открытия, с" }).fill("5");
  await page.getByRole("radio", { name: "Работает" }).click();
  await apply(page);
  const door = (await (await fetch(`${stand.url}/units?limit=500`)).json()) as {
    items: { uid: string; name: string }[];
  };
  const uid = door.items.find((u) => u.name === "Замок 1")?.uid;
  await fetch(`${stand.url}/test/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "unit.event", deviceId: uid, eventId: "unit" }),
  });
  await page.getByRole("tab", { name: /^Запуски/ }).click();
  await page
    .getByRole("region", { name: "Последние запуски" })
    .getByRole("button", { name: /^\d\d:\d\d:\d\d$/ })
    .click();
  const fire = page.getByRole("region", { name: "Последние запуски" });
  await expect(fire).toContainText("Открыть");
  await expect(fire).toContainText("Время открытия, с: 5");
});

test("вкладка «Запуски»: у объекта без камеры шаг «Камера объекта из события» не идёт, причина — словами", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: "Поднять тревогу" });
  await pickUnit(page, page.getByRole("main"), "Замок 1");
  await step(page)
    .getByRole("button", { name: /^Выбрать|камер/i })
    .first()
    .click();
  const pick = page.getByRole("dialog", { name: /^Выбрать:/ });
  await pick.getByRole("radio", { name: /^Камера объекта из события/ }).click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await page.getByRole("radio", { name: "Работает" }).click();
  await apply(page);
  const door = (await (await fetch(`${stand.url}/units?limit=500`)).json()) as {
    items: { uid: string; name: string }[];
  };
  await fetch(`${stand.url}/test/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      type: "unit.event",
      deviceId: door.items.find((u) => u.name === "Замок 1")?.uid,
      eventId: "unit",
    }),
  });
  await page.getByRole("tab", { name: /^Запуски/ }).click();
  await page
    .getByRole("region", { name: "Последние запуски" })
    .getByRole("button", { name: /^\d\d:\d\d:\d\d$/ })
    .click();
  await expect(page.getByRole("region", { name: "Последние запуски" })).toContainText(
    "у объекта из события нет камеры",
  );
});

/** Камеры объектов СКУД в ответах списка единиц: у всех, у каждого второго или ни у кого */
async function setCameras(page: Page, mode: "all" | "some" | "none") {
  await page.route(/\/units\?/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items?: { kind: string; properties: Record<string, unknown> }[] };
    (body.items ?? [])
      .filter((u) => /^acfa_/.test(u.kind))
      .forEach((u, i) => {
        u.properties["cameras"] = mode === "all" || (mode === "some" && i % 2 === 0) ? ["cam"] : [];
      });
    await route.fulfill({ response: res, json: body });
  });
}
async function eventCamerasStep(page: Page) {
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: "Поднять тревогу" });
  await pickUnit(page, page.getByRole("main"), "Эмулятор СКУД");
  await step(page)
    .getByRole("button", { name: /^Выбрать|камер/i })
    .first()
    .click();
  const pick = page.getByRole("dialog", { name: /^Выбрать:/ });
  await pick.getByRole("radio", { name: /^Камера объекта из события/ }).click();
  return pick;
}

test("камера объекта из события: есть у всех объектов события — прежняя подсказка", async ({ page, openApp }) => {
  await setCameras(page, "all");
  await openApp();
  const pick = await eventCamerasStep(page);
  await pick.getByRole("button", { name: "Готово" }).click();
  await expect(step(page).getByText("Сервер берёт основную камеру объекта.")).toBeVisible();
  await expect(step(page).getByText(/Камера есть у|Ни у одного объекта/)).toHaveCount(0);
});

test("камера объекта из события: есть у части объектов — сколько из скольких", async ({ page, openApp }) => {
  await setCameras(page, "some");
  await openApp();
  const pick = await eventCamerasStep(page);
  await expect(
    pick.getByText(/^Камера есть у \d+ из \d+ объектов события\. У остальных шаг не выполнится\.$/),
  ).toBeVisible();
  await pick.getByRole("button", { name: "Готово" }).click();
  const hint = step(page).getByText(/^Камера есть у \d+ из \d+ объектов события/);
  await expect(hint).toBeVisible();
  const [, n, all] = /(\d+) из (\d+)/.exec((await hint.textContent()) ?? "") ?? [];
  expect(Number(n)).toBeGreaterThan(0);
  expect(Number(n)).toBeLessThan(Number(all));
});

test("камера объекта из события: ни у одного объекта нет камеры — предупреждение с названием поля", async ({
  page,
  openApp,
}) => {
  await setCameras(page, "none");
  await openApp();
  const pick = await eventCamerasStep(page);
  await pick.getByRole("button", { name: "Готово" }).click();
  await expect(step(page).getByRole("alert")).toHaveText(
    "Ни у одного объекта события нет камеры. Шаг не выполнится. Камеру назначают на карточке объекта, в поле «Камеры».",
  );
});

test("событие «Единица СКУД»: у системы сказано, сколько объектов слышит правило", async ({ page, openApp }) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  const main = page.getByRole("main");
  await pickUnit(page, main, "Эмулятор СКУД");
  const all = main.getByText(/^Правило слышит события всех объектов системы «Эмулятор СКУД»: \d+\.$/);
  await expect(all).toBeVisible();
  const total = Number(/: (\d+)\./.exec((await all.textContent()) ?? "")?.[1]);
  expect(total).toBeGreaterThan(0);
  const template = main.getByRole("combobox", { name: "Шаблон", exact: true });
  const door = await template
    .locator("option")
    .filter({ hasText: /^Дверь с замком/ })
    .first()
    .getAttribute("value");
  await template.selectOption(door ?? "");
  const some = main.getByText(
    /^Правило слышит события всех объектов системы «Эмулятор СКУД» с шаблоном «Дверь с замком»: \d+\.$/,
  );
  await expect(some).toBeVisible();
  expect(Number(/: (\d+)\./.exec((await some.textContent()) ?? "")?.[1])).toBeLessThan(total);
});

test("пробный запуск: пример события берёт значение детали шаблона, форма даёт его править", async ({
  page,
  openApp,
}) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await page.getByLabel("Добавить действие").selectOption({ label: "Запись в журнал" });
  await step(page).getByRole("textbox", { name: "Текст записи" }).fill("Тег вышел за предел");
  const main = page.getByRole("main");
  await pickUnit(page, main, "OPC DA сервер АСУ ТП");
  await main.getByRole("combobox", { name: "Шаблон", exact: true }).selectOption({ label: "Аналоговый тег" });
  await main.getByRole("spinbutton", { name: "Значение: от" }).fill("80");
  await main.getByRole("spinbutton", { name: "Значение: до" }).fill("100");
  await main.getByRole("spinbutton", { name: "Значение: до" }).blur();
  await page.getByRole("button", { name: "Пробный запуск…" }).click();
  const dialog = page.getByRole("dialog");
  // Событие примера — число из диапазона, не пара «от — до»; шаблон и деталь можно править
  await expect(dialog.getByRole("combobox", { name: "Шаблон", exact: true }).locator("option:checked")).toHaveText(
    "Аналоговый тег",
  );
  const value = dialog.getByRole("spinbutton", { name: "Значение", exact: true });
  await expect(value).toHaveValue("90");
  await dialog.getByRole("button", { name: "Запустить пробно" }).click();
  await expect(dialog).not.toContainText("не подходит");
  await expect(dialog).toContainText("Тег вышел за предел");
  await expect(dialog).toContainText("Котёл 1");
  await dialog.getByRole("button", { name: "Изменить условия" }).click();
  await value.fill("50");
  await value.blur();
  await dialog.getByRole("button", { name: "Запустить пробно" }).click();
  await expect(dialog).toContainText("не подходит");
});

test("поиск события: «двер», «карт», «OPC» — событие СКУД среди первых трёх; «тревог» — оба действия", async ({
  page,
  openApp,
}) => {
  await openApp();
  await newRule(page);
  const search = async (label: string, word: string) => {
    await page.getByLabel(label).click();
    await page.getByPlaceholder("Поиск в списке…").fill(word);
    const names = await page.locator(".cbx-o").allInnerTexts();
    await page.keyboard.press("Escape");
    return names;
  };
  for (const word of ["двер", "карт", "OPC"]) {
    const first = (await search("Добавить событие", word)).slice(0, 3);
    expect(first.join("\n"), word).toContain(EVENT);
    expect(first.join("\n"), word).toContain("значение тега OPC");
    expect(first.join("\n"), word).not.toContain("есть значение «OPC");
  }
  const acts = (await search("Добавить действие", "тревог")).slice(0, 4).join("\n");
  expect(acts).toContain("Поднять тревогу");
  expect(acts).toContain(ACTION);
});

test("камера объекта из события: есть и у «Показать на видеостене»; команда экрану называет эти действия", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRule(page);
  await page.getByLabel("Добавить событие").selectOption({ label: EVENT });
  await pickUnit(page, page.getByRole("main"), "Эмулятор СКУД");
  await page.getByLabel("Добавить действие").selectOption({ label: "Команда экрану оператора" });
  await expect(page.getByText(/^У этой команды нет поля камеры\./)).toBeVisible();
  await step(page).getByRole("button", { name: "Убрать пункт 1" }).click();
  await page.getByLabel("Добавить действие").selectOption({ label: "Показать на видеостене" });
  await step(page)
    .getByRole("button", { name: /^Выбрать|камер/i })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: /^Выбрать:/ });
  await dialog.getByRole("radio", { name: /^Камера объекта из события/ }).click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await apply(page);
  const rule = (await rulesOf(stand.url)).find((r) => r.triggers.some((x) => x.event === "unit"));
  expect(rule?.steps[0]).toMatchObject({ action: "wall", target: { fromEvent: true, eventRef: "cameras" } });
});
