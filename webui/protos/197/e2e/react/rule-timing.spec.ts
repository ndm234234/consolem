import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Запуск и ожидание в правиле (прототип 197, пункты F274, F278, F279, DX2 отчёта о пробелах)
test.use({ ui: "new" });

const WALL = "Вход на видеостене по движению";

interface Unit {
  uid: string;
  name: string;
  properties: Record<string, unknown>;
}
type Step = Record<string, unknown>;
interface Rule {
  id: string;
  name: string;
  runAt?: Record<string, unknown> | null;
  ratePerMinute: number;
  steps: Step[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rulesOf = async (url: string) => (await read<{ items: Rule[] }>(`${url}/rules`)).items;
const ruleOf = async (url: string, name: string) => {
  const rule = (await rulesOf(url)).find((r) => r.name === name);
  if (!rule) throw new Error(`на сервере нет правила «${name}»`);
  return rule;
};
const unitsOf = async (url: string, query: string) =>
  (await read<{ items: Unit[] }>(`${url}/units?${query}&limit=50`)).items;
/** Камеры, чьи имена не повторяются: в окне выбора такую находят по имени */
const camerasOf = async (url: string) => {
  const list = await unitsOf(url, "kind=camera");
  return list.filter((u) => list.filter((x) => x.name.startsWith(u.name)).length === 1);
};
const at = (uid: string) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
const motion = (uid: string) => ({ source: "unit", event: "motion", target: at(uid), match: {} });
const wait = (sec: number) => ({ control: "wait", sec });
const DAILY = { days: [1, 2, 3, 4, 5, 6, 7], time: "00:00" };

/** Выключенное правило с этим содержимым: записать через API и открыть */
async function openWith(page: Page, url: string, name: string, more: object) {
  const base = await ruleOf(url, WALL);
  // Что сервер ставит сам, в новом правиле не пишут
  const own = /^(id|version|created|changed|mute|order|status)/;
  const body = Object.fromEntries(Object.entries(base).filter(([k]) => !own.test(k)));
  const res = await fetch(`${url}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      serverId: null,
      enabled: false,
      start: "manual",
      triggers: [],
      conditions: [],
      name,
      ...more,
    }),
  });
  expect(res.status, await res.text()).toBe(201);
  await page
    .getByRole("navigation", { name: "Разделы", exact: true })
    .getByText("Автоматизация", { exact: true })
    .click();
  await page.getByRole("treeitem", { name }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}
const main = (page: Page) => page.getByRole("main");
const stepOf = (page: Page, n: number | string) =>
  page.getByRole("group", { name: `Действие ${String(n)}`, exact: true });
const time = (page: Page, name: string) => main(page).getByRole("spinbutton", { name, exact: true });
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
/** Система прежней версии: этих признаков правил она не объявляет */
async function without(page: Page, ...features: string[]) {
  await page.route(/\/reference(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { ruleFeatures?: string[] };
    body.ruleFeatures = (body.ruleFeatures ?? []).filter((x) => !features.includes(x));
    await route.fulfill({ response: answer, json: body });
  });
}

/** Подсказка у «Выполнить не позже»: только в правиле, где шаг ждёт */
const VALID_AFTER_WAIT = "Если шаг ждёт, сервер считает время для следующих действий с конца ожидания.";

test("F274: интервал в секундах — без выбора дней; лимит запусков поднимают тут же", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const runAt = { days: [1, 2, 3], time: "09:30" };
  await openWith(page, stand.url, "Проверка по часам", {
    start: "schedule",
    runAt,
    ratePerMinute: 3,
    steps: [wait(1)],
  });
  // События у правила нет — и о событии поле не говорит
  await expect(main(page).getByText("с после запуска")).toBeVisible();
  const how = page.getByRole("radiogroup", { name: "Когда запускать" });
  await how.getByRole("radio", { name: "Через интервал" }).click();
  await expect(main(page).getByText("Работает: круглосуточно, каждый день")).toBeVisible();
  await expect(time(page, "Интервал")).toHaveValue("01:00:00");
  // Вернули назад — дни и время прежние
  await how.getByRole("radio", { name: "В заданное время" }).click();
  await expect(main(page).getByLabel("Время запуска")).toHaveValue("09:30");
  await how.getByRole("radio", { name: "Через интервал" }).click();
  await time(page, "Интервал").fill("10");
  await time(page, "Интервал").blur();
  await expect(time(page, "Интервал")).toHaveValue("00:00:10");
  await expect(main(page).getByText("Лимит правила — 3 запуска в минуту.")).toBeVisible();
  await main(page).getByRole("button", { name: "Поднять лимит до 6" }).click();
  await expect(main(page).getByText(/^Лимит правила/)).toHaveCount(0);
  // Интервал поправили — дни, время и сам интервал не теряются
  await how.getByRole("radio", { name: "В заданное время" }).click();
  await expect(main(page).getByLabel("Время запуска")).toHaveValue("09:30");
  await expect(main(page).getByRole("button", { name: "чт", exact: true })).toHaveAttribute("aria-pressed", "false");
  await how.getByRole("radio", { name: "Через интервал" }).click();
  await expect(time(page, "Интервал")).toHaveValue("00:00:10");
  await apply(page);
  expect(await ruleOf(stand.url, "Проверка по часам")).toMatchObject({
    runAt: { ...DAILY, everySec: 10 },
    ratePerMinute: 6,
  });
});

test("F274: дни и начало интервала меняют по кнопке, целые минуты остаются в минутах", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const runAt = { ...DAILY, everyMin: 5 };
  await openWith(page, stand.url, "Обход", { start: "schedule", runAt, steps: [wait(1)] });
  await expect(time(page, "Интервал")).toHaveValue("00:05:00");
  await main(page).getByRole("button", { name: "Изменить", exact: true }).click();
  await main(page).getByRole("button", { name: "сб", exact: true }).click();
  await main(page).getByRole("button", { name: "вс", exact: true }).click();
  await main(page).getByLabel("Начало").fill("08:00");
  await expect(main(page).getByText("Работает: пн–пт, с 08:00 до 24:00")).toBeVisible();
  await time(page, "Интервал").fill("1:30:00");
  await main(page).getByRole("checkbox", { name: "в случайный момент интервала" }).check();
  await apply(page);
  expect((await ruleOf(stand.url, "Обход")).runAt).toEqual({
    days: [1, 2, 3, 4, 5],
    time: "08:00",
    everyMin: 90,
    randomShift: true,
  });
});

test("F274: интервал вне предела — причина на экране, план не применить и у выключенного правила", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openWith(page, stand.url, "Предел", {
    start: "schedule",
    runAt: { ...DAILY, everySec: 30 },
    steps: [wait(1)],
  });
  const bad = "Укажите интервал от 1 секунды до 7 дней.";
  await time(page, "Интервал").fill("0");
  await expect(main(page).getByText(bad).first()).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByText(/Сервер не примет это правило/)).toContainText(bad);
  await expect(plan.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await plan.getByRole("button", { name: "Назад" }).click();
  await time(page, "Интервал").fill("168:00:00");
  await expect(main(page).getByText(bad)).toHaveCount(0);
  await apply(page);
  expect((await ruleOf(stand.url, "Предел")).runAt).toEqual({ ...DAILY, everySec: 604_800 });
});

test("F278: у «Дождаться конца» — ветки и ожидание без ограничения", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Конец шага", { steps: [wait(5), { control: "after", sec: 60 }] });
  const step = stepOf(page, 2);
  await step.getByRole("spinbutton", { name: "не дольше" }).fill("1:30");
  await step.getByRole("checkbox", { name: "разные действия: закончился и не закончился" }).check();
  await expect(main(page).getByText("если закончился", { exact: true })).toBeVisible();
  await expect(main(page).getByText("если не закончился вовремя", { exact: true })).toBeVisible();
  await main(page).getByLabel("Добавить действие").nth(0).selectOption("Ждать");
  await main(page).getByLabel("Добавить действие").nth(1).selectOption("Ждать");
  await apply(page);
  const saved = (await ruleOf(stand.url, "Конец шага")).steps[1];
  expect(saved).toMatchObject({
    control: "after",
    sec: 90,
    yes: [{ control: "wait" }],
    no: [{ control: "wait" }],
  });
  // Срок вне предела сервер не примет и у выключенного правила; «без ограничения» его не прячет
  await step.getByRole("spinbutton", { name: "не дольше" }).fill("0");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByText(/Сервер не примет это правило/)).toBeVisible();
  await expect(plan.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await plan.getByRole("button", { name: "Назад" }).click();
  // Без ограничения второй ветки нет: действия из неё убирают только с согласия
  await step.getByRole("checkbox", { name: "без ограничения" }).click();
  const ask = page.getByRole("dialog", { name: "Убрать вторую ветку?" });
  await ask.getByRole("button", { name: "Отмена" }).click();
  await expect(step.getByRole("checkbox", { name: "без ограничения" })).not.toBeChecked();
  await step.getByRole("checkbox", { name: "без ограничения" }).click();
  await ask.getByRole("button", { name: /^Убрать/ }).click();
  await expect(main(page).getByText("если не закончился вовремя", { exact: true })).toHaveCount(0);
  await expect(step.getByRole("spinbutton", { name: "не дольше" })).toBeDisabled();
  await apply(page);
  expect((await ruleOf(stand.url, "Конец шага")).steps[1]).toMatchObject({
    sec: 60,
    noLimit: true,
    yes: [{ control: "wait" }],
  });
});

test("F278: план говорит о разных действиях, пока в них ничего нет", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Пустые ветки", { steps: [wait(5), { control: "after", sec: 60 }] });
  await stepOf(page, 2).getByRole("checkbox", { name: "разные действия: закончился и не закончился" }).check();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog").getByRole("row").last()).toContainText(
    "(разные действия: закончился и не закончился)",
  );
});

test("F279: «Ждать событие» кончает любое из событий; без событий — замена на «Ждать»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const [first, second] = await camerasOf(stand.url);
  if (!first || !second) throw new Error("в наборе demo нет двух камер");
  await openWith(page, stand.url, "Одно из событий", {
    steps: [{ control: "waitEvent", event: motion(first.uid), sec: 30, yes: [], no: [] }],
  });
  const step = stepOf(page, 1);
  await expect(main(page).getByText(VALID_AFTER_WAIT)).toBeVisible();
  await step.getByLabel("Добавить событие").selectOption({ label: "Детектор: движение" });
  await expect(step.getByText("Шаг кончается на первом из этих событий.")).toBeVisible();
  await step.getByRole("button", { name: /^Выбрать камеру/ }).click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(second.name);
  await pick
    .getByRole("checkbox", { name: new RegExp(`^${second.name}`) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await apply(page);
  expect((await ruleOf(stand.url, "Одно из событий")).steps[0]).toMatchObject({
    event: { event: "motion", target: { include: [{ uid: first.uid }] } },
    moreEvents: [{ event: "motion", target: { include: [{ uid: second.uid }] } }],
  });
  // Первое убрали — первым стало второе, а списка больше нет
  await step.getByRole("button", { name: "Убрать событие 1" }).click();
  await apply(page);
  const left = (await ruleOf(stand.url, "Одно из событий")).steps[0];
  expect(left).toMatchObject({ event: { target: { include: [{ uid: second.uid }] } } });
  expect(left?.["moreEvents"] ?? []).toEqual([]);
  await step.getByRole("button", { name: "Убрать событие 1" }).click();
  await expect(step.getByText("Выберите событие. Если нужно ждать только время, замените шаг.")).toBeVisible();
  await step.getByRole("button", { name: "Заменить шагом «Ждать»" }).click();
  await apply(page);
  expect((await ruleOf(stand.url, "Одно из событий")).steps).toEqual([wait(30)]);
});

test("DX2: звук — до времени или события, и ещё немного после события", async ({ page, openApp, stand }) => {
  await openApp();
  const [camera] = await camerasOf(stand.url);
  const speaker = (await unitsOf(stand.url, "implements=vms.talk/1")).find((u) =>
    Array.isArray(u.properties["audioFiles"]),
  );
  const [sound] = (speaker?.properties["audioFiles"] ?? []) as { path: string }[];
  if (!camera || !speaker || !sound) throw new Error("в наборе demo нет камеры или динамика со звуками");
  const play = { type: "unitAction", action: "play", target: at(speaker.uid), params: { file: sound.path } };
  await openWith(page, stand.url, "Сирена до события", { steps: [play] });
  const step = stepOf(page, 1);
  const until = step.getByRole("combobox", { name: "Закончить", exact: true });
  await expect(main(page).getByText(VALID_AFTER_WAIT)).toHaveCount(0);
  // Звук находят и по слову «сирена»
  await main(page).getByRole("combobox", { name: "Добавить действие", exact: true }).click();
  await page.keyboard.type("сирен");
  await expect(page.locator(".cbx-o").filter({ hasText: /^Воспроизвести звук на устройстве/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await until.selectOption({ label: "через заданное время или после события" });
  await step.getByRole("spinbutton", { name: /^Секунд/ }).fill("30");
  await step.getByLabel("Добавить событие конца").selectOption({ label: "Детектор: движение" });
  await expect(step.getByText(/^Звук кончается через заданное время или на первом событии/)).toBeVisible();
  // У события нет объекта — звук на нём не кончится: ошибка говорит об этом, хотя событие бывает у камеры
  await expect(step.getByText("Выберите объект для события", { exact: false }).first()).toBeVisible();
  await step.getByRole("button", { name: "Выберите объект" }).click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(camera.name);
  await pick
    .getByRole("checkbox", { name: new RegExp(`^${camera.name}`) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await apply(page);
  const endEvents = [{ event: "motion", deviceId: camera.uid }];
  expect((await ruleOf(stand.url, "Сирена до события")).steps[0]?.["params"]).toMatchObject({
    until: "timeOrEvent",
    seconds: 30,
    endEvents,
  });
  // Ещё несколько секунд — только у звука, который кончает одно событие
  await expect(step.getByRole("spinbutton", { name: /^Ещё после события/ })).toHaveCount(0);
  await until.selectOption({ label: "после события" });
  await step.getByRole("spinbutton", { name: /^Ещё после события/ }).fill("10");
  await apply(page);
  expect((await ruleOf(stand.url, "Сирена до события")).steps[0]?.["params"]).toEqual({
    file: sound.path,
    until: "endEvent",
    endEvents,
    afterSec: 10,
  });
});

test("система не объявила новых признаков — их полей нет, прежние работают", async ({ page, openApp, stand }) => {
  await without(page, "everySec", "afterBranches", "waitAny", "waitNoLimit");
  await openApp();
  const [camera] = await camerasOf(stand.url);
  if (!camera) throw new Error("в наборе demo нет камеры");
  await openWith(page, stand.url, "Прежняя система", {
    start: "schedule",
    runAt: { ...DAILY, everyMin: 10 },
    steps: [
      wait(5),
      { control: "after", sec: 60 },
      { control: "waitEvent", event: motion(camera.uid), sec: 30, yes: [], no: [] },
    ],
  });
  await expect(main(page).getByRole("checkbox", { name: "без ограничения" })).toHaveCount(0);
  await expect(main(page).getByRole("checkbox", { name: "разные действия: закончился и не закончился" })).toHaveCount(
    0,
  );
  await expect(stepOf(page, 3).getByLabel("Добавить событие")).toHaveCount(0);
  // Секунд система не знает: в запрос они не уходят
  await time(page, "Интервал").fill("30");
  const bad = "Укажите интервал от 1 минуты до 7 дней, без секунд.";
  await expect(main(page).getByText(bad).first()).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByText(/Сервер не примет это правило/)).toContainText(bad);
  await expect(plan.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await plan.getByRole("button", { name: "Назад" }).click();
  await time(page, "Интервал").fill("00:20:00");
  await apply(page);
  const saved = await ruleOf(stand.url, "Прежняя система");
  expect(saved.runAt).toEqual({ ...DAILY, everyMin: 20 });
  expect(saved.steps[1]).toEqual({ control: "after", sec: 60 });
});
