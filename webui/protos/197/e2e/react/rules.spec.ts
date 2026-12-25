import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  logOnly: boolean;
  ratePerMinute: number;
  mute: unknown;
  steps: { target?: { include: { uid: string }[] } }[];
}
const openRules = async (page: Page) =>
  page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
const row = (page: Page, name: string) => page.getByRole("treeitem", { name });
const read = async <T>(url: string): Promise<T> => (await (await fetch(url)).json()) as T;
const ruleOf = async (url: string, name: string) =>
  (await read<{ items: Rule[] }>(`${url}/rules`)).items.find((r) => r.name === name);

test("правила: список, фильтр, обзор", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await page
    .getByRole("toolbar", { name: "Фильтр правил" })
    .getByRole("button", { name: /^Выключены/ })
    .click();
  await expect(row(page, "Свет на складе по датчику")).toBeVisible();
  await expect(row(page, "Сирена по двери")).toHaveCount(0);
});

test("правило: изменить, уйти без сохранения, план, применить", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await row(page, "Сирена по двери").click();
  await page.getByLabel("Запусков в минуту").fill("9");
  await row(page, "Открыть шлагбаум").click();
  await page.getByRole("dialog").getByRole("button", { name: "Остаться" }).click();
  await expect(page.getByRole("heading", { name: "Сирена по двери" })).toBeVisible();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByRole("dialog").getByText("Не больше запусков в минуту")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText("Правило применено")).toBeVisible();
  expect((await ruleOf(stand.url, "Сирена по двери"))?.ratePerMinute).toBe(9);
  await page.getByRole("tab", { name: /История/ }).click();
  await expect(page.getByText("Не больше запусков в минуту: 6 → 9")).toBeVisible();
});

test("правило из шаблона: с ошибкой включённым не создать, исправить, создать", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /Вручную/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("radio", { name: /Открыть шлагбаум/ }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill("Въезд");
  await expect(page.getByRole("radio", { name: "Работает" })).toBeChecked();
  // Причина — над карточкой и у самого шага
  await expect(page.getByText("«Управлять реле»: не выбрано устройство")).toHaveCount(2);
  const plan = page.getByRole("button", { name: /^Показать план/ });
  const apply = page.getByRole("dialog").getByRole("button", { name: /^Применить/ });
  await plan.click();
  await expect(apply).toBeDisabled();
  await page.getByRole("dialog").getByRole("button", { name: "Назад" }).click();
  expect(await ruleOf(stand.url, "Въезд")).toBeUndefined();

  await page.getByRole("button", { name: "Выбрать реле…" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Реле 1");
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /^Реле 1/ })
    .first()
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Готово" }).click();
  await plan.click();
  await apply.click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const rule = await ruleOf(stand.url, "Въезд");
  expect(rule?.enabled).toBe(true);
  expect(rule?.steps[0]?.target?.include).toHaveLength(1);
});

test("правило: включить, приглушить, удалить с отсчётом и отменить", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  const menu = async (item: string) => {
    await row(page, "Свет на складе по датчику").click({ button: "right" });
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  };
  const rule = () => ruleOf(stand.url, "Свет на складе по датчику");
  await menu("Включить");
  await expect.poll(async () => (await rule())?.enabled).toBe(true);
  await menu("Приглушить…");
  await page.getByRole("dialog").getByLabel("Причина").fill("ремонт");
  await page.getByRole("dialog").getByRole("button", { name: "Приглушить" }).click();
  await expect.poll(async () => (await rule())?.mute).toMatchObject({ reason: "ремонт" });
  await menu("Удалить…");
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await page.getByRole("button", { name: "Отменить" }).last().click();
  await expect(row(page, "Свет на складе по датчику")).toBeVisible();
  expect(await rule()).toBeDefined();
});

test("пробный запуск ничего не выполняет", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Охрана входа ночью").click();
  await page.getByRole("button", { name: "Пробный запуск…" }).click();
  await page.getByRole("button", { name: "Запустить пробно" }).click();
  await expect(page.getByText("Это проверка. Правило ничего не выполнило")).toBeVisible();
});

test("вопрос оператору: запустить, ответить в колокольчике", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Вопрос оператору: проверка").click();
  await page.getByRole("button", { name: "Запустить сейчас" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Запустить", exact: true }).click();
  await page.getByRole("button", { name: "Вопросы операторам: 1" }).click();
  await expect(page.getByText("Проверка: оператор на месте?").first()).toBeVisible();
  await page.getByRole("button", { name: "Да", exact: true }).click();
  await expect(page.getByText("«Вопрос оператору: проверка»: Ответ принят: Да")).toBeVisible();
  await expect(page.getByRole("button", { name: "Вопросы операторам", exact: true })).toBeVisible();
});

test("между камерами: правило с поиском камер", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await page.getByRole("treeitem", { name: "Между камерами" }).click();
  await page.getByRole("main").getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByLabel("Имя", { exact: true }).fill("Проба");
  for (const side of ["Камера события", "Камера действия"]) {
    await page.getByLabel(side).fill("главный");
    await page.getByRole("main").getByRole("button", { name: "Главный вход" }).click();
    await expect(page.getByLabel(side)).toHaveAttribute("placeholder", "Главный вход");
  }
  await page.getByRole("button", { name: "Применить" }).click();
  await expect(page.getByText("нет данных от исполнителя")).toBeVisible();
});

test("режимы: включить на час и вернуть по расписанию", async ({ page, openApp, stand }) => {
  const current = () => read<{ source: string; modeId: string | null }>(`${stand.url}/modes/current`);
  await openApp();
  await openRules(page);
  await row(page, "Режимы").click();
  await page.getByRole("row", { name: "Обслуживание" }).getByRole("button", { name: "Включить…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Включить" }).click();
  await expect.poll(async () => (await current()).source).toBe("manual");
  await page.getByRole("button", { name: "Вернуть по расписанию" }).first().click();
  await expect.poll(async () => (await current()).source).toBe("schedule");
});

test("расписание: добавить интервал, сохранить", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await row(page, "Расписания").click();
  await row(page, "Рабочие дни").click();
  await page.getByRole("button", { name: "сб: добавить интервал" }).click();
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Расписание «Рабочие дни»: сохранено")).toBeVisible();
  const { items } = await read<{ items: { name: string; week: unknown[][] }[] }>(`${stand.url}/schedules`);
  expect(items.find((s) => s.name === "Рабочие дни")?.week[5]).toHaveLength(1);
});

test("событие списка номеров: список и запись с поиском", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await row(page, "Вход на видеостене по движению").click();
  const event = page.getByLabel("Вид события 1");
  const plate = await event
    .locator("option", { hasText: /номер.*спис|спис.*номер/i })
    .first()
    .getAttribute("value");
  await event.selectOption(plate);
  await page.getByLabel("Список", { exact: true }).selectOption({ label: "Автопарк" });
  await page.getByRole("combobox", { name: "Запись", exact: true }).fill("Фургон 2");
  await page
    .getByRole("option", { name: /Фургон 2/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило применено")).toBeVisible();
  const { triggers } = (await ruleOf(stand.url, "Вход на видеостене по движению")) as unknown as {
    triggers: { match: object }[];
  };
  expect(triggers[0]?.match).toMatchObject({ entryId: "p-0102" });
});

test("новое правило с нуля: движение и запись, событие ищут в списке", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await expect(page.getByLabel("Добавить действие").locator("option:checked")).toHaveText("Добавить действие…");
  await page.getByLabel("Добавить действие").selectOption({ label: "Записывать" });
  const event = page.getByLabel("Вид события 1");
  await expect(event.locator("option:checked")).toHaveText("Детектор: движение");
  await expect(page.getByLabel("Вид пункта 1").locator("option:checked")).toHaveText("Записывать");

  await event.click();
  await page.keyboard.type("пересечение линии");
  await expect(page.getByText(/^Показано \d+ из \d+$/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(event).toBeFocused();
  await expect(event.locator("option:checked")).toHaveText("Детектор: движение");

  await page.getByText("Поля события").click();
  const json = page.getByRole("textbox", { name: "Поля события" });
  await json.fill("{pass");
  await json.blur();
  await expect(page.getByText(/^Нужен объект JSON/)).toBeVisible();
  await expect(json).toHaveValue("");

  await page.getByRole("radio", { name: "Выключено" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  expect(await ruleOf(stand.url, "Новое правило")).toMatchObject({
    triggers: [{ event: "motion" }],
    steps: [{ action: "record", target: { fromEvent: true }, params: { duration: "event" } }],
  });
});

test("возврат версии поверх неприменённой правки: с вопросом", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Сирена по двери").click();
  await page.getByLabel("Запусков в минуту").fill("9");
  await page.getByRole("tab", { name: /История/ }).click();
  const back = page.getByRole("button", { name: "Вернуть эту версию" }).first();
  await back.click();
  await page.getByRole("dialog").getByRole("button", { name: "Остаться" }).click();
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  await back.click();
  await page.getByRole("dialog").getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(page.getByRole("dialog", { name: /^План/ })).toBeVisible();
});

test("поля события по схеме: диапазон, ошибка границ, пробный запуск", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("radio", { name: /Лицо в списке — тревога/ }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill("Лицо 50–70");
  await page.getByRole("button", { name: "Выбрать камеру…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Главный вход");
  await dialog
    .getByRole("checkbox", { name: /^Главный вход/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Готово" }).click();

  const from = page.getByLabel("Возраст, лет: от");
  await from.fill("80");
  await page.getByLabel("Возраст, лет: до").fill("70");
  await page.getByLabel("Возраст, лет: до").blur();
  await expect(page.locator(".rl-fn .rl-err")).toHaveText("Значение «от» больше значения «до». Исправьте границы.");
  await from.fill("50");
  await from.press("Enter");
  await expect(page.locator(".rl-fn .rl-err")).toHaveCount(0);
  await page.getByLabel("Пол", { exact: true }).selectOption({ label: "Пол: мужской" });
  await page.getByLabel("Лицо живое").selectOption({ label: "Лицо живое: нет" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const rule = (await ruleOf(stand.url, "Лицо 50–70")) as unknown as {
    enabled: boolean;
    triggers: { match: object }[];
  };
  expect(rule.enabled).toBe(true);
  expect(rule.triggers[0]?.match).toEqual({
    presence: "yes",
    age: { min: 50, max: 70 },
    gender: 2,
    liveness: false,
  });

  await page.getByRole("button", { name: "Пробный запуск" }).click();
  const age = dialog.getByLabel("Возраст", { exact: true });
  await expect(age).toHaveValue("60");
  await dialog.getByRole("button", { name: "Запустить пробно" }).click();
  const came = dialog.getByText(/возраст от 50 до 70 лет.* пришло/);
  await expect(came).toBeVisible();
  await dialog.getByRole("button", { name: "Изменить условия" }).click();
  await age.fill("30");
  await dialog.getByRole("button", { name: "Запустить пробно" }).click();
  await expect(dialog.getByText(/возраст 30 лет/).first()).toBeVisible();
  await expect(came).toHaveCount(0);
});

test("нагрузка сервера: поиск по значению, «вне диапазона», один сервер", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Вход на видеостене по движению").click();
  await page.getByLabel("Вид события 1").click();
  await page.keyboard.type("диск");
  const found = page.locator(".cbx-o", { hasText: "Сервер: порог нагрузки" });
  await expect(found.locator(".cbx-why")).toHaveText("есть значение «диск»");
  await found.click();
  await expect(page.getByLabel("Диск")).toHaveCount(0);
  await page.getByLabel("Что", { exact: true }).selectOption({ label: "Что: диск" });
  await expect(page.getByLabel("Диск")).toBeVisible();
  await page.getByLabel("Что", { exact: true }).selectOption({ label: "Что: процессор" });
  await expect(page.getByLabel("Диск")).toHaveCount(0);
  await page.getByLabel("Как меняется").selectOption({ label: "Как меняется: вышло из диапазона" });
  await page.getByLabel("Мин, %").fill("20");
  await page.getByLabel("Макс, %").fill("80");
  await page.getByRole("button", { name: "Выбрать сервер…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("treeitem", { name: /^Все серверы домена/ }).first()).toBeVisible();
  await dialog.locator('[role=treeitem][aria-level="3"]').first().click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByText(/вне диапазона от 20 до 80 %/).first()).toBeVisible();
});

test("событие расписания: поиск по имени, выбор, просмотр", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Вход на видеостене по движению").click();
  await page.getByLabel("Вид события 1").click();
  await page.keyboard.type("рабочие дни");
  await page.locator(".cbx-o", { hasText: "Расписание: начало или конец" }).click();
  await page.getByLabel("Расписание", { exact: true }).selectOption({ label: "Рабочие дни" });
  await page.getByRole("button", { name: "Посмотреть…" }).click();
  await expect(page.getByRole("dialog")).toContainText("Рабочие дни");
});

test("черновик правила: ждёт в другом разделе, другое правило — с вопросом", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Сирена по двери").click();
  const rate = page.getByLabel("Запусков в минуту");
  await rate.fill("9");
  const rail = page.getByRole("navigation", { name: "Разделы" });
  await rail.getByRole("tab", { name: "Оборудование" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await rail.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(rate).toHaveValue("9");
  // «Обзор» черновик не трогает
  await page.getByRole("treeitem", { name: /^Обзор/ }).click();
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await row(page, "Открыть шлагбаум").click();
  const ask = page.getByRole("dialog", { name: "Изменения не применены" });
  await expect(ask.getByText("«Сирена по двери» не применено: 1 изменение")).toBeVisible();
  await ask.getByRole("button", { name: "Остаться" }).click();
  await row(page, "Сирена по двери").click();
  await expect(rate).toHaveValue("9");
  await row(page, "Открыть шлагбаум").click();
  await ask.getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(page.getByRole("heading", { name: "Открыть шлагбаум" })).toBeVisible();
  // «Назад» ведёт на правило уже без правки
  await page.goBack();
  await page.goBack();
  await row(page, "Сирена по двери").click();
  await expect(rate).toHaveValue("6");
});

test("новое правило из шаблона: черновик ждёт, окно выбора держит выбор", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  const height = async () => (await page.getByRole("dialog").boundingBox())?.height;
  const first = await height();
  await page.getByRole("button", { name: "Далее" }).click();
  expect(await height()).toBe(first);
  await page.getByRole("radio", { name: /Начало расписания — запись/ }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill("Ночная запись");
  await page.getByLabel("Название").press("Tab");
  await page.getByRole("treeitem", { name: /^Обзор/ }).click();
  await page.getByRole("treeitem", { name: /Ночная запись/ }).click();
  await expect(page.getByLabel("Название")).toHaveValue("Ночная запись");

  // Сервер находят по имени камеры; щелчок мимо окна выбор не сбрасывает
  await page.getByRole("button", { name: /^Выбрать сервер/ }).click();
  const pick = page.getByRole("dialog");
  await pick.getByPlaceholder("Имя сервера или его камеры…").fill("Главный вход");
  await pick.getByRole("checkbox", { name: /есть камера «Главный вход»/ }).click();
  await page.mouse.click(5, 5);
  await expect(pick.getByRole("checkbox", { name: /есть камера «Главный вход»/ })).toBeChecked();
  await pick.getByRole("button", { name: "Готово" }).click();

  // Ещё одно новое правило — с вопросом о первом
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(page.getByLabel("Название")).toHaveValue("Новое правило");
});

test("длинный список сразу после ввода в другом поле открыт с первого щелчка", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("radio", { name: /Лицо в списке — тревога/ }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  const search = page.getByPlaceholder("Поиск в списке…");
  const option = page.locator(".cbx-o", { hasText: "Детектор: движение" }).first();
  // Название пишется сразу, возраст — при уходе из поля
  for (const [field, text] of [
    ["Возраст, лет: от", "50"],
    ["Название", "Лицо 50"],
  ] as const) {
    await page.getByLabel(field).fill(text);
    await page.getByLabel("Добавить событие").click();
    await expect(search).toBeFocused();
    await page.keyboard.type("движение");
    await expect(option).toBeVisible();
    await expect(page.getByLabel(field)).toHaveValue(text);
    if (field !== "Название") await page.keyboard.press("Escape");
  }
  await option.click();
  await expect(page.getByLabel("Вид события 2").locator("option:checked")).toHaveText("Детектор: движение");
});

test("режим «выключает все правила»: у правила сказано, где это задают", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  await row(page, "Охрана входа ночью").click();
  await expect(page.getByText("Это задают в «Режимах», а не в правиле.")).toBeVisible();
});

test.describe("часы браузера в другом поясе", () => {
  test.use({ timezoneId: "Asia/Tokyo" });
  test("пробный запуск: время в поясе системы", async ({ page, openApp }) => {
    await openApp();
    await openRules(page);
    await row(page, "Охрана входа ночью").click();
    const moscow = () =>
      new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", timeStyle: "short" }).format(Date.now());
    const before = moscow();
    await page.getByRole("button", { name: "Пробный запуск…" }).click();
    const time = page.getByLabel(/^Время (проверки|запуска)/);
    await expect(time).toHaveValue(new RegExp(`^(${before}|${moscow()})$`));
    await time.fill("03:07");
    const sent = page.waitForRequest((r) => r.url().endsWith("/rules/test"));
    await page.getByRole("button", { name: "Запустить пробно" }).click();
    expect(((await sent).postDataJSON() as { at: string }).at).toMatch(/T00:07:00/);
    await expect(page.getByText("Что правило сделало бы в 03:07")).toBeVisible();
  });
});

test("событие «содержит»: слова читаемы, правка другого поля фразу не стирает", async ({ page, openApp, stand }) => {
  await openApp();
  const list = await read<{ items: (Rule & { version: string; triggers: object[] })[] }>(`${stand.url}/rules`);
  const rule = list.items.find((r) => r.name === "Сирена по двери");
  const source = (await read<{ items: { uid: string }[] }>(`${stand.url}/units?kind=eventsrc`)).items[0];
  const own = "auto changedAt changedBy createdAt createdBy id mute order status version".split(" ");
  const body = Object.fromEntries(Object.entries(rule ?? {}).filter(([key]) => !own.includes(key)));
  const match = { line: { contains: ["молоко", "хлеб"] } };
  const target = { include: [{ uid: source?.uid }], exclude: [], gone: [], fromEvent: false };
  const answer = await fetch(`${stand.url}/rules/${rule?.id ?? ""}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": `"${rule?.version ?? ""}"` },
    body: JSON.stringify({ ...body, triggers: [{ source: "unit", event: "text", target, match }] }),
  });
  expect(answer.status, await answer.text()).toBe(200);
  await page.reload();
  await openRules(page);
  await row(page, "Сирена по двери").click();
  // Слова — как их вводят: каждое в фигурных скобках, как в старой
  await expect(page.locator("main")).toContainText("текст содержит «{молоко} {хлеб}»");
  await expect(page.getByRole("combobox", { name: "Текст содержит" })).toHaveValue("{молоко} {хлеб}");
  await page.getByLabel("Запусков в минуту").fill("9");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText("Правило применено")).toBeVisible();
  const saved = (await ruleOf(stand.url, "Сирена по двери")) as unknown as { triggers: { match: object }[] };
  expect(saved.triggers[0]?.match).toEqual(match);
});

test("действие: сменить вид — устройства остаются, у нового их выбирают", async ({ page, openApp, stand }) => {
  await openApp();
  await openRules(page);
  await row(page, "Охрана входа ночью").click();
  const was = (await ruleOf(stand.url, "Охрана входа ночью"))?.steps[0]?.target?.include;
  await page.getByLabel("Вид пункта 1").selectOption("Поставить на охрану");
  await page.getByLabel("Добавить действие").last().selectOption("Ждать");
  await page.getByLabel("Вид пункта 4").selectOption("Снять с охраны");
  await expect(
    page.getByRole("group", { name: "Действие 4", exact: true }).getByRole("button", { name: /^Выбрать камеру/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Убрать пункт 4" }).click();
  // Число вне предела остаётся на экране, причина сказана
  await page.getByLabel("Вид пункта 2").selectOption("Ждать");
  const seconds = page.getByRole("group", { name: "Действие 2", exact: true }).getByRole("spinbutton");
  await seconds.fill("9999");
  await expect(page.getByText("«Ждать»: укажите время от 00:00:01 до 01:00:00.").first()).toBeVisible();
  await seconds.fill("5");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило применено")).toBeVisible();
  expect((await ruleOf(stand.url, "Охрана входа ночью"))?.steps[0]?.target?.include).toEqual(was);
});

test("«Выключить» не стирает «Только журнал», «Отменить» убирает версию", async ({ page, openApp, stand }) => {
  const name = "Проверка сирены по понедельникам";
  await openApp();
  await openRules(page);
  const rule = () => ruleOf(stand.url, name);
  const id = (await rule())?.id ?? "";
  const versions = async () => (await read<{ items: unknown[] }>(`${stand.url}/rules/${id}/versions`)).items.length;
  const before = await versions();
  await row(page, name).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Выключить", exact: true }).click();
  await expect.poll(rule).toMatchObject({ enabled: false, logOnly: true });
  await page.getByRole("button", { name: "Отменить" }).last().click();
  await expect.poll(rule).toMatchObject({ enabled: true, logOnly: true });
  expect(await versions()).toBe(before);
});

test("окна выбора в правиле: фокус в поиске до первого кадра, после закрытия — на кнопке", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRules(page);
  await row(page, "Сирена по двери").click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Сирена по двери" })).toBeVisible();
  // Пока окно открывается, кадров нет: фокус, который ставят со следующим кадром, не придёт, и набранное пропадёт
  const frames = (on: boolean) =>
    page.evaluate(`window.frame ??= requestAnimationFrame; window.requestAnimationFrame = ${on ? "frame" : "() => 0"}`);
  for (const [opener, search] of [
    [main.locator(".rl-pick").first(), "Поиск областей и устройств"],
    [main.getByRole("button", { name: "Несколько событий…" }), "Поиск событий"],
  ] as const) {
    // С клавиатуры: щелчок в WebKit не ставит фокус на кнопку, и возвращать его некуда
    await opener.focus();
    await frames(false);
    await page.keyboard.press("Enter");
    const field = page.getByRole("dialog").getByLabel(search);
    await expect(field).toBeFocused();
    await page.keyboard.type("вход");
    await expect(field).toHaveValue("вход");
    await frames(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
});
