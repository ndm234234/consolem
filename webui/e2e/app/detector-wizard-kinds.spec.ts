import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Правки Максима 2026-12-14 (прототип 158, старая e55a1b1c): мастер «Добавить детекторы» — свойства видов аналитики
// по схеме (порядок, зависимые поля, пределы вида на сервере), события правила флажками, «Что искать» ведёт событие;
// внешний распознаватель FaceCube+ — мастер «Добавить на сервер» из окна детектора лиц
const GATE = "30000121-0000-4000-8000-000000000000";
const FACE = "30000013-0072-4000-8000-000000000002";
const OFFICE = "20000001-0000-4000-8000-000000000000";

interface Unit {
  uid: string;
  name: string;
  kind: string;
  properties: Record<string, unknown>;
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const childrenOf = async (url: string, uid: string) =>
  (await read<{ items: Unit[] }>(`${url}/units?parentId=${uid}`)).items;

const box = (page: Page) => page.locator(".dc-box");
const step = (page: Page) => box(page).locator(".dc-st.on");
const kind = (page: Page, name: string) =>
  box(page).locator(
    `xpath=.//*[contains(concat(' ', normalize-space(@class), ' '), ' cp-det ')]` +
      `[.//*[contains(@class, 'cp-det-nm')][normalize-space(text()[1]) = '${name}']]`,
  );
const pick = (page: Page, name: string) => kind(page, name).getByRole("radio").check();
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
/** Поле формы по подписи. */
const row = (scope: Locator, label: string) =>
  scope
    .locator(".dc-form > div")
    .filter({ has: scope.page().locator("label", { hasText: new RegExp(`^${label}( |$)`) }) });
const field = (scope: Locator, label: string) => row(scope, label).locator("input, select");
const switchOf = (scope: Locator, label: string) =>
  scope.locator(".dc-form .ln-sw").filter({ hasText: label }).getByRole("switch");
/** Поля формы по порядку: текст поля начинается с подписи. */
const inOrder = (names: string[]) => names.map((n) => new RegExp(`^${n}`));

async function setup(page: Page, openApp: (q?: string) => Promise<void>, name: string) {
  await openApp();
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page.locator("main").getByRole("button", { name: "Добавить детекторы" }).click();
  await expect(box(page).getByLabel("Поток камеры")).toBeVisible({ timeout: 15_000 });
  await box(page).getByPlaceholder("Найти вид детектора…").fill(name);
  await pick(page, name);
  await next(page);
  await box(page).getByPlaceholder("Имя, IP, модель, сервер…").fill("Ворота №1");
  await box(page)
    .locator(".cp-row")
    .filter({ has: page.locator(".cp-name", { hasText: /Ворота №1$/ }) })
    .getByRole("checkbox")
    .check();
  await next(page);
  return box(page).locator(".dc-set");
}

test("дым и огонь: поля по схеме, правило — на отмеченные события, «Что искать» ведёт событие", async ({
  page,
  openApp,
  stand,
}) => {
  const set = await setup(page, openApp, "Детектор дыма и огня");
  await test.step("поля в порядке окна детектора, без файла нейросети", async () => {
    await expect(set.locator(".dc-form > div")).toHaveText(
      inOrder([
        "Что искать",
        "Чувствительность",
        "Измерений подряд до сработки",
        "Не реагировать на чёрно-белое изображение",
        "Искать мелкие объекты по частям кадра",
        "Записывать маску движения",
        "Декодер видео",
        "Кадров в секунду",
      ]),
    );
    await expect(field(set, "Что искать").locator("option")).toHaveText(["Дым и огонь", "Огонь", "Дым"]);
  });
  await test.step("щелчок по переключателю сразу после ввода числа не теряется", async () => {
    await field(set, "Измерений подряд до сработки").fill("9");
    await switchOf(set, "Не реагировать на чёрно-белое изображение").click();
    await expect(switchOf(set, "Не реагировать на чёрно-белое изображение")).toHaveAttribute("aria-checked", "true");
    await expect(field(set, "Измерений подряд до сработки")).toHaveValue("9");
  });
  const events = box(page).getByRole("group", { name: "События для правила" });
  const fire = events.getByRole("checkbox", { name: "Детектор: огонь" });
  const smoke = events.getByRole("checkbox", { name: "Детектор: дым" });
  await test.step("«Правило»: события флажками, отмечено главное", async () => {
    await next(page);
    await expect(step(page)).toContainText("Правило");
    await expect(fire).toBeChecked();
    await expect(smoke).not.toBeChecked();
    await expect(box(page)).toContainText(
      "На остальные события консоль не создаст правило. Сервер запишет их в журнал.",
    );
  });
  await test.step("все флажки сняты: «Далее» ждёт выбора", async () => {
    await fire.uncheck();
    await expect(box(page).getByRole("alert")).toHaveText(
      "Нужно хотя бы одно событие. Чтобы не создавать правило, выбрать «Ничего не делать».",
    );
    await expect(box(page).getByRole("button", { name: "Далее" })).toBeDisabled();
    await fire.check();
    await smoke.check();
    await expect(box(page)).toContainText("2 правила, по одному на событие. У них общие «При условии» и «То».");
  });
  await test.step("«Что искать: Дым» — событие одно, флажков нет", async () => {
    await back(page);
    await field(set, "Что искать").selectOption({ label: "Дым" });
    await next(page);
    await expect(step(page)).toContainText("Правило");
    await expect(events).toHaveCount(0);
    await expect(box(page).locator(".cp-col")).toContainText("Детектор: дым");
  });
  await test.step("создаётся детектор с полями и одно правило на дым", async () => {
    await next(page);
    const rules: unknown[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/rules") rules.push(r.postDataJSON());
    });
    await box(page)
      .getByRole("button", { name: /^Создать 1 детектор/ })
      .click();
    await expect(box(page)).toBeHidden();
    const made = async () =>
      (await childrenOf(stand.url, GATE)).find((u) => u.properties["analyticsKind"] === "fireSmoke");
    await expect.poll(made).toBeTruthy();
    expect((await made())?.properties).toMatchObject({ fireTarget: "smoke", confirmFrames: 9, ignoreMonochrome: true });
    await expect.poll(() => rules.length).toBe(1);
    expect(rules[0]).toMatchObject({ triggers: [{ event: "smoke" }] });
  });
});

test("пределы вида: отказ сервера встаёт под поле, шаг не меняется", async ({ page, openApp }) => {
  const set = await setup(page, openApp, "Детектор дыма и огня");
  await field(set, "Измерений подряд до сработки").fill("3");
  const asked = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/units/validate"));
  await box(page).getByRole("button", { name: "Далее" }).click();
  expect((await asked).postDataJSON()).toMatchObject({
    items: [{ create: { parentId: GATE, properties: { analyticsKind: "fireSmoke", confirmFrames: 3 } } }],
  });
  await expect(row(set, "Измерений подряд до сработки")).toContainText("Измерений подряд до сработки: не меньше 5");
  await expect(step(page)).toContainText("Настройка");
  await field(set, "Измерений подряд до сработки").fill("6");
  await expect(row(set, "Измерений подряд до сработки")).not.toContainText("не меньше 5");
  await next(page);
  await expect(step(page)).toContainText("Правило");
});

test("звук: «Все события звука», «Звук пропал» прячет долю шума и оставляет одно событие", async ({
  page,
  openApp,
}) => {
  const set = await setup(page, openApp, "Детектор звука");
  const what = field(set, "Что слушать");
  await expect(what.locator("option")).toHaveText(["Все события звука", "Звук пропал", "Звук есть", "Шум"]);
  await expect(row(set, "Доля шума")).toBeVisible();
  await what.selectOption({ label: "Звук пропал" });
  await expect(row(set, "Доля шума")).toHaveCount(0);
  await expect(row(set, "Задержка конца тревоги")).toHaveCount(0);
  await next(page);
  await expect(step(page)).toContainText("Правило");
  await expect(box(page).getByRole("group", { name: "События для правила" })).toHaveCount(0);
  await back(page);
  await what.selectOption({ label: "Все события звука" });
  await expect(row(set, "Доля шума")).toBeVisible();
  await next(page);
  await expect(box(page).getByRole("group", { name: "События для правила" }).getByRole("checkbox")).toHaveCount(11);
});

test("изменение сцены: последнюю проверку не снять; средства защиты: поля окна названы строкой", async ({
  page,
  openApp,
}) => {
  const set = await setup(page, openApp, "Детектор изменения сцены");
  const checks = row(set, "Что проверять").getByRole("checkbox");
  await expect(checks).toHaveCount(5);
  for (let i = 0; i < 4; i++) await checks.nth(i).uncheck();
  await checks.nth(4).click();
  await expect(checks.nth(4)).toBeChecked();
  await expect(page.getByText("Оставить хотя бы один вариант.")).toBeVisible();
  await back(page);
  await back(page);
  await box(page).getByPlaceholder("Найти вид детектора…").fill("Детектор средств защиты");
  await pick(page, "Детектор средств защиты");
  await next(page);
  await next(page);
  await expect(set.locator(".dc-skip")).toHaveText(
    "«Нейросети средств защиты», «Наименьший размер человека» задают в окне детектора после создания.",
  );
});

test("внешний распознаватель: мастер из окна детектора лиц, проверка до запроса, все поля схемы", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${FACE}`);
  await page.getByRole("button", { name: "Добавить распознаватель…" }).click();
  const wizard = page.locator("#wizDr, [role=dialog]").filter({ hasText: "Добавить на сервер" });
  await wizard.getByRole("button", { name: /^Внешний распознаватель/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  const on = wizard.getByRole("switch", { name: "Подключаться к распознавателю" });
  await expect(on).toHaveAttribute("aria-checked", "true");
  await expect(wizard).toContainText("Пока переключатель выключен, детекторы лиц не используют этот распознаватель.");
  await expect(wizard).toContainText("Если поле пустое, сервер не задаёт пароль.");
  const address = wizard.getByLabel("Адрес", { exact: true });
  const port = wizard.getByLabel("Порт", { exact: true });
  await expect(address).toHaveValue("127.0.0.1");
  await expect(port).toHaveValue("10111");
  let posted = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/units") posted++;
  });
  await address.fill("");
  await port.fill("70000");
  await wizard.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(wizard).toContainText("Ввести адрес сервера распознавателя.");
  await expect(wizard).toContainText("Ввести число от 1 до 65535.");
  expect(posted).toBe(0);
  await address.fill("10.20.1.41");
  await port.fill("10112");
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/units");
  await wizard.getByRole("button", { name: "Добавить", exact: true }).click();
  expect((await sent).postDataJSON()).toMatchObject({
    items: [
      {
        kind: "recognizer.ext",
        parentId: OFFICE,
        properties: {
          enabled: true,
          address: "10.20.1.41",
          port: 10112,
          login: "",
          recognizerType: 0,
          listMinimalScore: 0,
        },
      },
    ],
  });
  await expect
    .poll(async () => (await childrenOf(stand.url, OFFICE)).filter((u) => u.kind === "recognizer.ext").length)
    .toBe(2);
});

test("окно выбора папки: щелчок выбирает строку, второй щелчок подряд открывает папку", async ({ page, openApp }) => {
  await openApp(`#node=60000014-0000-4000-8000-000000000000`);
  await page.locator("main").getByRole("button", { name: "Обзор…" }).click();
  const rows = page.locator(".sp-row:not([disabled])");
  // Папка тома пуста: выше — диск с папками
  await expect(async () => {
    if (!(await rows.count())) await page.getByRole("button", { name: "Вверх" }).click({ timeout: 1000 });
    await expect(rows.first()).toBeVisible({ timeout: 1000 });
  }).toPass();
  const folder = rows.filter({ has: page.locator(".lucide-folder, [data-icon=folder], .ic-folder") }).first();
  const target = (await folder.count()) ? folder : rows.first();
  const name = ((await target.locator(".sp-nm").textContent()) ?? "").trim();
  await target.click();
  await expect(target).toHaveAttribute("aria-selected", "true");
  await page.locator(".sp-row", { hasText: name }).first().dblclick();
  await expect(page.locator(".sp-row", { hasText: name })).toHaveCount(0);
});
