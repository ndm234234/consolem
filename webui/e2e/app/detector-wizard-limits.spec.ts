import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Мастер «Добавить детекторы» из прототипа 147 и проход за человека 2026-12-10 (tests/ui-master-detektorov.js):
// поток камеры, «Движение» по умолчанию, повтор и предел (detectorLimits), мешающий детектор, форма по схеме семейства,
// маскирование по людям, правила ONVIF Profile M
const GLAV = "30000013-0000-4000-8000-000000000000";
const SKLAD = "30000044-0000-4000-8000-000000000000";
const GATE = "30000121-0000-4000-8000-000000000000";

interface Unit {
  uid: string;
  name: string;
  properties: Record<string, unknown>;
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const childrenOf = async (url: string, uid: string) =>
  (await read<{ items: Unit[] }>(`${url}/units?parentId=${uid}`)).items;

const box = (page: Page) => page.locator(".dc-box");
/** Строка вида: имя — первый текст строки, под ним — пояснение или причина. */
const kind = (page: Page, name: string) =>
  box(page).locator(
    `xpath=.//*[contains(concat(' ', normalize-space(@class), ' '), ' cp-det ')]` +
      `[.//*[contains(@class, 'cp-det-nm')][normalize-space(text()[1]) = '${name}']]`,
  );
const pick = (page: Page, name: string) => kind(page, name).getByRole("radio").check();
const about = (page: Page, name: string) => kind(page, name).locator("small");
const again = (page: Page) => box(page).locator(".dc-wo").getByRole("switch");
const step = (page: Page) => box(page).locator(".dc-st.on");
/** «Далее»: щелчок, который пропал при перерисовке, повторяем, пока шаг не сменится. */
async function next(page: Page) {
  const was = (await step(page).textContent()) ?? "";
  await expect(async () => {
    if ((await step(page).textContent()) === was)
      await box(page).getByRole("button", { name: "Далее" }).click({ timeout: 1000 });
    await expect(step(page)).not.toHaveText(was, { timeout: 1000 });
  }).toPass();
}
const back = (page: Page) => box(page).getByRole("button", { name: "Назад" }).click();
const camera = (page: Page, name: string) =>
  box(page)
    .locator(".cp-row")
    .filter({ has: page.locator(".cp-name", { hasText: new RegExp(`${name}$`) }) })
    // В наборе две «Парковки»: вторая — на сервере без связи
    .filter({ hasNotText: "сервер без связи" });
const find = (page: Page, name: string) => box(page).getByPlaceholder("Имя, IP, модель, сервер…").fill(name);
/** Поле формы по подписи. */
const field = (scope: Locator, label: string) =>
  scope
    .locator(".dc-form > div")
    .filter({ has: scope.page().getByText(label, { exact: true }) })
    .locator("input, select");
const tip = async (el: Locator) => (await el.getAttribute("data-tip")) ?? (await el.getAttribute("title"));

async function openOne(page: Page, openApp: (q?: string) => Promise<void>, uid: string) {
  await openApp(`#node=${uid}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await expect(box(page)).toBeVisible();
}
async function openAll(page: Page, openApp: (q?: string) => Promise<void>) {
  await openApp();
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page.locator("main").getByRole("button", { name: "Добавить детекторы" }).click();
  // Мастер прочёл камеры: у выбранного вида — поле потока
  await expect(box(page).getByLabel("Поток камеры")).toBeVisible({ timeout: 15_000 });
}
/** Без правила: «Правило» — «Ничего не делать», если шаг есть. */
async function toEnd(page: Page) {
  for (let i = 0; i < 4; i++) {
    const now = (await step(page).textContent()) ?? "";
    if (/Проверка/.test(now)) return;
    if (/Правило/.test(now))
      await box(page)
        .getByRole("radio", { name: /^Ничего не делать/ })
        .check();
    await next(page);
  }
}

test("одна камера: «уже есть» по потоку, повтор сам, причина с камерой и кнопкой", async ({ page, openApp }) => {
  await openOne(page, openApp, GLAV);
  await test.step("вид с пределом 1, который уже есть, недоступен", async () => {
    await expect(about(page, "Оставленный предмет")).toHaveText("уже есть");
    await expect(kind(page, "Оставленный предмет").getByRole("radio")).toBeDisabled();
  });
  await test.step("«Движение» называет число на камере и на выбранном потоке", async () => {
    // За счётом может идти описание вида через « · »
    await expect(about(page, "Движение")).toHaveText(/^уже есть: 2, на потоке «Основной»: 1( · |$)/);
    await expect(kind(page, "Движение").getByRole("radio")).toBeEnabled();
  });
  await test.step("выбор вида, который уже есть, включает «Создать ещё один»", async () => {
    await pick(page, "Движение");
    await expect(box(page).getByText("Создать ещё один, если такой детектор уже есть")).toBeVisible();
    await expect(again(page)).toHaveAttribute("aria-checked", "true");
    await again(page).click();
    await expect(again(page)).toHaveAttribute("aria-checked", "false");
    await box(page).getByLabel("Поток камеры").selectOption({ label: "Второй" });
    await expect(again(page)).toHaveAttribute("aria-checked", "false");
    await expect(about(page, "Движение")).toHaveText(/^уже есть: 2, на потоке «Второй»: 1( · |$)/);
    await pick(page, "Пересечение линии");
    await pick(page, "Движение");
    await expect(again(page)).toHaveAttribute("aria-checked", "true");
  });
  await test.step("аналитика, которой мешает соседняя, называет камеру и даёт кнопку", async () => {
    const tv = kind(page, "Лица TV");
    await expect(tv.getByRole("radio")).toBeDisabled();
    await expect(about(page, "Лица TV")).toHaveText(
      /^Нельзя вместе с «Лица VA»: на сервере уже работает 1 детектор\. Камера: «Главный вход»\.$/,
    );
    await expect(tv.getByRole("button", { name: "Открыть «Лица VA»" })).toBeVisible();
  });
});

test("одна камера: мешает встроенный детектор — кнопка открывает его", async ({ page, openApp }) => {
  await openOne(page, openApp, SKLAD);
  const va = kind(page, "Лица VA");
  await expect(about(page, "Лица VA")).toHaveText("мешает «Лица (встроенные)» — выключите его");
  await expect(va.getByRole("radio")).toBeDisabled();
  await va.getByRole("button", { name: "Открыть «Лица (встроенные)»" }).click();
  await expect(box(page)).toBeHidden();
  await expect(page.locator(".dw-sec").first()).toBeVisible();
  await expect(page.locator("main")).toContainText("Лица (встроенные)");
});

test("одна камера: «Правило» и «Проверка» одного размера, «Изменить правило»", async ({ page, openApp }) => {
  await openOne(page, openApp, GLAV);
  await expect(about(page, "Движение")).toHaveText(/^уже есть/);
  await pick(page, "Движение");
  await next(page);
  await next(page);
  await expect(step(page)).toContainText("Правило");
  const at = async () => {
    const r = await box(page).locator(".cfoot .btn.pri, .cfoot button.pri").last().boundingBox();
    return `${Math.round((r?.x ?? 0) + (r?.width ?? 0))},${Math.round(r?.y ?? 0)}`;
  };
  // Окно меняет размер плавно: ждём, пока кнопка встанет
  const settle = async () => {
    let was = "";
    await expect.poll(async () => was === (was = await at())).toBe(true);
    return was;
  };
  const onRule = await settle();
  await next(page);
  await expect(step(page)).toContainText("Проверка");
  expect(await settle()).toBe(onRule);
  await expect(box(page).getByText("Консоль создаст это правило вместе с детекторами.")).toBeVisible();
  await box(page)
    .getByRole("button", { name: /^Изменить( правило)?$/ })
    .click();
  await expect(step(page)).toContainText("Правило");
});

test("много камер: «Движение» по умолчанию, поток, повтор и предел в столбце камер", async ({ page, openApp }) => {
  await openAll(page, openApp);
  await test.step("выбрано «Движение», у серверного вида — поток камеры", async () => {
    await expect(kind(page, "Движение").getByRole("radio")).toBeChecked();
    const stream = box(page).getByLabel("Поток камеры");
    await expect(stream.locator("option")).toHaveText(["Основной", "Второй"]);
    await expect(
      box(page).getByText("Детектор разбирает этот поток. Второй поток меньше: нагрузка на сервер ниже."),
    ).toBeVisible();
  });
  await test.step("у встроенного вида потока нет", async () => {
    await pick(page, "Движение на камере");
    await expect(box(page).getByLabel("Поток камеры")).toHaveCount(0);
    await expect(box(page).getByText("Встроенный детектор работает на камере. Поток выбирать не нужно.")).toBeVisible();
  });
  await test.step("переключатель повтора и предел", async () => {
    await pick(page, "Оставленный предмет");
    await expect(again(page)).toBeVisible();
    await pick(page, "Движение");
    await expect(again(page)).toHaveAttribute("aria-checked", "false");
    await expect(box(page).getByText("Сервер разрешает до 10 таких детекторов на поток камеры.")).toBeVisible();
    await pick(page, "Маскирование по людям");
    await expect(
      box(page).getByText("Сервер разрешает сколько угодно таких детекторов на поток камеры."),
    ).toBeVisible();
  });
  await test.step("«уже есть» и «будет ещё один»", async () => {
    await pick(page, "Движение");
    await next(page);
    await find(page, "Главный вход");
    await expect(camera(page, "Главный вход").locator(".cp-note")).toHaveText("уже есть");
    await back(page);
    await again(page).click();
    await next(page);
    await expect(camera(page, "Главный вход").locator(".cp-note")).toHaveText("будет ещё один: 2 из 10");
  });
  await test.step("встроенный с пределом 2: «предел 2 из 2»", async () => {
    await back(page);
    await pick(page, "Движение на камере");
    await expect(again(page)).toHaveAttribute("aria-checked", "false");
    await next(page);
    await find(page, "Парковка");
    await expect(camera(page, "Парковка").locator(".cp-note")).toHaveText("уже есть");
    await back(page);
    await again(page).click();
    await next(page);
    await expect(camera(page, "Парковка").locator(".cp-note")).toHaveText("предел 2 из 2");
    await expect(camera(page, "Парковка").getByRole("checkbox")).toBeDisabled();
  });
  await test.step("серверный вид, которому мешает встроенный", async () => {
    await back(page);
    await pick(page, "Лица VA");
    await next(page);
    await find(page, "Склад офиса");
    const note = camera(page, "Склад офиса").locator(".cp-note");
    await expect(note).toHaveText("мешает «Лица (встроенные)» — выключите его");
    expect(await tip(note)).toMatch(
      /^Встроенный детектор «Лица \(встроенные\)» на этой камере не работает вместе с этим детектором\. Выключите один из них/,
    );
  });
});

test("поток уходит на сервер и в план", async ({ page, openApp, stand }) => {
  await openAll(page, openApp);
  await box(page).getByLabel("Поток камеры").selectOption({ label: "Второй" });
  await next(page);
  await find(page, "Ворота №1");
  await camera(page, "Ворота №1").getByRole("checkbox").check();
  await next(page);
  await toEnd(page);
  await expect(box(page).locator(".bk-table thead")).toContainText("Поток");
  await expect(box(page).locator(".bk-table tbody tr").first()).toContainText("Второй");
  await box(page)
    .getByRole("button", { name: /^Создать 1 детектор/ })
    .click();
  await expect(box(page)).toBeHidden();
  await expect
    .poll(async () => (await childrenOf(stand.url, GATE)).find((u) => u.properties["detectorKind"] === "motion"))
    .toBeTruthy();
  const made = (await childrenOf(stand.url, GATE)).find((u) => u.properties["detectorKind"] === "motion");
  expect(made?.properties["stream"]).toBe("sub");
});

test("маскирование по людям: части тела и запись маски", async ({ page, openApp, stand }) => {
  await openAll(page, openApp);
  await pick(page, "Маскирование по людям");
  await next(page);
  await find(page, "Ворота №1");
  await camera(page, "Ворота №1").getByRole("checkbox").check();
  await next(page);
  const set = box(page).locator(".dc-set");
  const chips = set.locator(".dw-chip");
  await expect(chips).toHaveText(["Голова", "Плечи", "Предплечья", "Кисти", "Туловище", "Бёдра", "Голени", "Ступни"]);
  await expect(set.locator(".dw-chip.on")).toHaveText(["Голова"]);
  await expect(set.getByText("Сервер закрывает выбранные части тела у каждого человека в кадре.")).toBeVisible();
  const record = set.locator(".ln-sw", { hasText: "Записывать маску в архив" }).getByRole("switch");
  await expect(record).toHaveAttribute("aria-checked", "true");
  await chips.filter({ hasText: "Плечи" }).click();
  await record.click();
  await expect(record).toHaveAttribute("aria-checked", "false");
  await expect(set.locator(".dc-set-ft")).toContainText("Изменено: 2");
  await set.getByRole("button", { name: "Вернуть умолчания" }).click();
  await expect(set.locator(".dc-set-ft")).not.toContainText("Изменено");
  await expect(set.locator(".dw-chip.on")).toHaveText(["Голова"]);
  await chips.filter({ hasText: "Плечи" }).click();
  await expect(set.locator(".dc-set-ft")).toContainText("Изменено: 1");
  await toEnd(page);
  await box(page)
    .getByRole("button", { name: /^Создать 1 детектор/ })
    .click();
  await expect(box(page)).toBeHidden();
  await expect
    .poll(async () => (await childrenOf(stand.url, GATE)).find((u) => u.properties["detectorKind"] === "privacy"))
    .toBeTruthy();
  const made = (await childrenOf(stand.url, GATE)).find((u) => u.properties["detectorKind"] === "privacy");
  expect(made?.properties["maskParts"]).toEqual(["head", "shoulders"]);
  expect(made?.properties["recordMask"]).toBeUndefined();
});

async function setup(page: Page, openApp: (q?: string) => Promise<void>, name: string) {
  await openAll(page, openApp);
  await pick(page, name);
  await next(page);
  await find(page, "Ворота №1");
  await camera(page, "Ворота №1").getByRole("checkbox").check();
  await next(page);
  return box(page).locator(".dc-set");
}
test("свойства вида — формой по схеме семейства: Исчезновение предмета", async ({ page, openApp }) => {
  const set = await setup(page, openApp, "Исчезновение предмета");
  await expect(set.locator(".dc-form > div").first()).toBeVisible();
  await expect(set).not.toContainText("Свойства этого вида задают в окне детектора после создания");
  await field(set, "Неподвижность").fill("30");
  await expect(set.locator(".dc-set-ft")).toContainText("Изменено: 1");
});
test("свойства вида: детектор дыма и огня — форма семейства", async ({ page, openApp }) => {
  const set = await setup(page, openApp, "Детектор дыма и огня");
  await expect(set.locator(".dc-form > div").first()).toBeVisible();
  await expect(set).toContainText("Что искать");
  await expect(set).not.toContainText("Сервер не назвал свойства этого вида");
});
test("свойства вида: распознавание ТС RR — форма семейства", async ({ page, openApp }) => {
  const set = await setup(page, openApp, "Распознавание ТС RR");
  await expect(set.locator(".dc-form > div").first()).toBeVisible();
});

const PM_LEFT =
  "Камера умеет правила ONVIF Profile M: «Rule: LineDetector». Чтобы включить правило, нажать «Детектор».";
/** Мастер с вкладки камеры «Ворота №1» создаёт детектор по правилу «Rule: CellMotionDetector». */
async function makeRule(page: Page, openApp: (q?: string) => Promise<void>, stand: { url: string }) {
  await openOne(page, openApp, GATE);
  const group = box(page).locator(".dc-grp", { hasText: "Правила ONVIF Profile M" });
  await expect(group.locator(".dc-sec small")).toHaveText(
    "Устройство сообщает, какие правила оно умеет. Настройки правила задаёт устройство.",
  );
  await pick(page, "Rule: CellMotionDetector");
  await next(page);
  const set = box(page).locator(".dc-set");
  await expect(set.getByRole("heading", { name: "Настройки правила ONVIF Profile M" })).toBeVisible();
  const sens = field(set, "Чувствительность");
  await expect(sens).toHaveValue("50");
  await expect(sens).toHaveAttribute("min", "0");
  await expect(sens).toHaveAttribute("max", "100");
  await expect(field(set, "Клеток с движением, не меньше")).toHaveValue("5");
  await sens.fill("70");
  await expect(set.locator(".dc-set-ft")).toContainText("Изменено: 1");
  await toEnd(page);
  await expect(box(page)).toContainText("Чувствительность: 70");
  await box(page)
    .getByRole("button", { name: /^Создать 1 детектор/ })
    .click();
  await expect(box(page)).toBeHidden();
  const made = async () =>
    (await childrenOf(stand.url, GATE)).find((u) => u.properties["template"] === "tmpl.onvif.cellmotion");
  await expect.poll(made).toBeTruthy();
  expect((await made())?.properties["ruleParams"]).toEqual({
    MinCount: 5,
    AlarmOnDelay: 100,
    AlarmOffDelay: 1000,
    Sensitivity: 70,
  });
  // Мастер открыли с вкладки камеры; перезагрузка — без сброса стенда
  await page.reload();
  await expect(page.getByText(PM_LEFT)).toBeVisible();
  const sec = page.locator(".dw-sec", {
    has: page.getByRole("heading", { name: "Настройки правила ONVIF Profile M" }),
  });
  // Щелчок, который пропал при перерисовке списка, повторяем
  await expect(async () => {
    if (!(await sec.count())) await page.locator("main").getByText("Rule: CellMotionDetector").first().click();
    await expect(sec).toBeVisible({ timeout: 2000 });
  }).toPass();
  await field(sec, "Клеток с движением, не меньше").fill("9");
  return made;
}

test("правило ONVIF Profile M: мастер, окно детектора, вкладка камеры", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GATE}&tab=det`);
  await expect(
    page.getByText(
      "Камера умеет правила ONVIF Profile M: «Rule: CellMotionDetector», «Rule: LineDetector». Чтобы включить правило, нажать «Детектор».",
    ),
  ).toBeVisible();
  const made = await makeRule(page, openApp, stand);
  await expect(page.getByText(/^Не применено: 1 изменение — /)).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("row", { name: / 5 9( |$)/ })).toBeVisible();
  await page
    .getByRole("button", { name: /^Применить/ })
    .last()
    .click();
  await expect
    .poll(async () => (await made())?.properties["ruleParams"])
    .toMatchObject({ MinCount: 9, Sensitivity: 70 });
  await page.reload();
  await expect(page.getByText(PM_LEFT)).toBeVisible();
});

test("правило ONVIF Profile M: план называет настройку подписью устройства", async ({ page, openApp, stand }) => {
  // Подпись — в схеме правила у камеры: план детектора берёт камеру из кэша (Д-7)
  await makeRule(page, openApp, stand);
  await expect(page.getByText("Не применено: 1 изменение — Клеток с движением, не меньше")).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("row", { name: "1 Клеток с движением, не меньше 5 9" })).toBeVisible();
});
