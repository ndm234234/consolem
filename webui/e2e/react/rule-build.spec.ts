import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Сборка правила на схеме (прототип 190, пункты F273, F275, F282, F283, F284 отчёта о пробелах)
test.use({ ui: "new", look: "asIs" });

const NIGHT = "70000001-0000-4000-8000-000000000000";
const SIREN = "70000002-0000-4000-8000-000000000000";
const FENCE = "70000003-0000-4000-8000-000000000000";
const main = (page: Page) => page.locator("#main");
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const look = (page: Page, name: "Список" | "Схема") =>
  main(page).getByRole("radiogroup", { name: "Вид хода правила" }).getByRole("radio", { name });
/** Узел схемы по началу его текста: «2 Реле» */
const node = (page: Page, text: string) =>
  main(page)
    .locator(".rch-ed .rch-node")
    .filter({ hasText: new RegExp(`^${text.replaceAll(".", "\\.")}`) });
/** «+» перед шагом с этим номером */
const plus = (page: Page, n: string) =>
  main(page).getByRole("combobox", { name: `Вставить действие сюда: шаг ${n}`, exact: true });
const more = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
const undo = (page: Page) => main(page).getByRole("button", { name: "Отменить правку", exact: true });
const redo = (page: Page) => main(page).getByRole("button", { name: "Повторить правку", exact: true });

async function apply(page: Page) {
  await plan(page).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
interface Step {
  control?: string;
  action?: string;
  yes?: Step[];
  no?: Step[];
  [key: string]: unknown;
}
async function ruleOf(url: string, id: string) {
  const rules = (await (await fetch(`${url}/rules`)).json()) as { items?: { id: string }[] } | { id: string }[];
  const rule = (Array.isArray(rules) ? rules : (rules.items ?? [])).find((r) => r.id === id);
  return rule as unknown as { steps: Step[]; triggers: Step[]; conditions: Step[] };
}
const named = (steps: Step[]) => steps.map((s) => s.control ?? s.action);

test("правило открывается схемой; «Список» остаётся выбранным у следующего правила", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await expect(look(page, "Схема")).toBeChecked();
  await expect(node(page, "2 Реле")).toBeVisible();
  await expect(main(page).getByRole("combobox", { name: "Вид пункта 1" })).toHaveCount(0);
  await look(page, "Список").click();
  await expect(main(page).getByRole("combobox", { name: "Вид пункта 1" })).toBeVisible();
  await page.getByRole("treeitem", { name: /Сирена по двери/ }).click();
  await expect(main(page).getByRole("combobox", { name: "Вид пункта 1" })).toBeVisible();
  await expect(look(page, "Список")).toBeChecked();
});

test("«+» на линии вставляет действие в это место, и в ветке тоже", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${NIGHT}`);
  await plus(page, "2").selectOption({ label: "Ждать" });
  const added = dialog(page, "Новый шаг 2");
  await added.getByRole("spinbutton").first().fill("7");
  await added.getByRole("button", { name: "Добавить шаг" }).click();
  await expect(added).toHaveCount(0);
  // Новый узел берёт фокус, шаги ниже сменили номера
  await expect(node(page, "2 Ждать")).toBeFocused();
  await expect(node(page, "3 Реле")).toBeVisible();
  await plus(page, "4Б.2").selectOption({ label: "Запись в журнал" });
  const inner = dialog(page, "Новый шаг 4Б.2");
  await inner.getByRole("textbox").first().fill("Вход без пропуска");
  await inner.getByRole("button", { name: "Добавить шаг" }).click();
  await expect(node(page, "4Б.3 Письмо")).toBeVisible();
  await apply(page);
  const { steps } = await ruleOf(stand.url, NIGHT);
  expect(named(steps)).toEqual(["record", "wait", "output", "waitEvent"]);
  expect(named(steps[3]?.no ?? [])).toEqual(["alarm", "write", "email"]);
});

test("«Отмена» в окне нового шага не оставляет следа", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await plus(page, "1").selectOption({ label: "Ждать" });
  await dialog(page, "Новый шаг 1").getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(node(page, "1 Записывать")).toBeVisible();
  await expect(plan(page)).toHaveCount(0);
  await expect(undo(page)).toBeDisabled();
});

test("список: «+» между строками вставляет действие перед шагом", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${NIGHT}&view=list`);
  await main(page)
    .getByRole("combobox", { name: "Вставить действие перед шагом 2", exact: true })
    .selectOption({ label: "Ждать" });
  await expect(main(page).getByRole("combobox", { name: "Вид пункта 2", exact: true })).toHaveValue("c:wait");
  await expect(main(page).getByRole("combobox", { name: "Вид пункта 3", exact: true })).toHaveValue("u:output");
  await apply(page);
  expect(named((await ruleOf(stand.url, NIGHT)).steps)).toEqual(["record", "wait", "output", "waitEvent"]);
});

test("отмена и повтор: кнопки и клавиши, буквы подряд — один шаг", async ({ page, openApp }) => {
  await openApp(`#rule=${SIREN}`);
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeDisabled();
  await more(page, "Действия с шагом 1").click();
  await page.getByRole("menuitem", { name: "Убрать шаг" }).click();
  await expect(node(page, "1 Письмо")).toBeVisible();
  // Фокус — на соседе, который встал на место убранного
  await expect(node(page, "1 Письмо")).toBeFocused();
  const name = main(page).getByRole("textbox", { name: "Название" });
  await name.pressSequentially(" ночью");
  await undo(page).click();
  await expect(name).toHaveValue("Сирена по двери");
  await expect(node(page, "1 Письмо")).toBeVisible();
  await undo(page).click();
  await expect(node(page, "1 Реле")).toBeVisible();
  await expect(undo(page)).toBeDisabled();
  await expect(plan(page)).toHaveCount(0);
  await node(page, "2 Письмо").focus();
  await page.keyboard.press("ControlOrMeta+Shift+Z");
  await expect(node(page, "1 Письмо")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(node(page, "1 Реле")).toBeVisible();
  // Новая правка после отмены: повторять нечего
  await expect(redo(page)).toBeEnabled();
  await plus(page, "1").selectOption({ label: "Прервать выполнение" });
  await expect(redo(page)).toBeDisabled();
});

test("история правок — у своего правила; после «Сбросить» отменять нечего", async ({ page, openApp }) => {
  await openApp(`#rule=${SIREN}`);
  await plus(page, "1").selectOption({ label: "Прервать выполнение" });
  await expect(undo(page)).toBeEnabled();
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  const sure = page.getByRole("dialog").getByRole("button", { name: /Сбросить/ });
  if (await sure.isVisible()) await sure.click();
  await expect(plan(page)).toHaveCount(0);
  await expect(undo(page)).toBeDisabled();
  await page.getByRole("treeitem", { name: /Охрана входа ночью/ }).click();
  await expect(undo(page)).toBeDisabled();
});

test("шаг с ошибкой: причина под ним — в списке, на схеме и в его окне", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await plus(page, "1").selectOption("u:output");
  const added = dialog(page, "Новый шаг 1");
  const why = /не выбран/;
  await expect(added.getByRole("status")).toContainText(why);
  await added.getByRole("button", { name: "Добавить шаг" }).click();
  await expect(node(page, "1 Реле")).toContainText(why);
  await expect(node(page, "1 Реле")).toHaveClass(/\bbad\b/);
  await expect(main(page).locator(".rch-ed .rch-node.bad")).toHaveCount(1);
  await look(page, "Список").click();
  const row = main(page).locator(".rl-wrong");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(why);
  await expect(row.getByRole("combobox", { name: "Вид пункта 1", exact: true })).toBeVisible();
  // Причину читает и программа экранного доступа
  await expect(row).toHaveAccessibleDescription(why);
});

test("удалённое устройство названо у самого шага", async ({ page, openApp }) => {
  await openApp(`#rule=${FENCE}`);
  await expect(node(page, "1А.1")).toContainText("Купол 1");
  await expect(node(page, "1А.1")).toHaveClass(/\bbad\b/);
});

test("перенос из меню: в ветку и обратно; куда нельзя — кнопка не работает", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${NIGHT}`);
  await more(page, "Действия с шагом 1").click();
  await page.getByRole("menuitem", { name: "Перенести…" }).click();
  const to = (n: string) => main(page).getByRole("button", { name: `Перенести сюда: место ${n}`, exact: true });
  await expect(to("1")).toBeDisabled();
  await expect(to("1")).toHaveAttribute("title", "Шаг уже стоит здесь");
  await to("3Б.2").click();
  // Шаг ушёл, номера ниже сдвинулись: ветка теперь у шага 2
  await expect(node(page, "2Б.2 Записывать")).toBeFocused();
  await more(page, "Действия с шагом 2").click();
  await page.getByRole("menuitem", { name: "Перенести…" }).click();
  await expect(to("2Б.1")).toHaveAttribute("title", "Шаг нельзя перенести в его собственную ветку");
  await page.keyboard.press("Escape");
  await expect(to("1")).toHaveCount(0);
  await apply(page);
  const { steps } = await ruleOf(stand.url, NIGHT);
  expect(named(steps)).toEqual(["output", "waitEvent"]);
  expect(named(steps[1]?.no ?? [])).toEqual(["alarm", "record", "email"]);
});

test("перенос мышью; отпустили мимо или нажали Esc — всё на месте", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  const from = node(page, "1 Записывать");
  const grab = async () => {
    await from.scrollIntoViewIfNeeded();
    const box = await boxOf(from);
    await page.mouse.move(box.x + 60, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + 70, box.y + 30, { steps: 4 });
    await expect(page.locator(".rch-ghost")).toContainText("1 Записывать");
  };
  await grab();
  await page.keyboard.press("Escape");
  await expect(page.locator(".rch-ghost")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(from).toBeVisible();
  await expect(plan(page)).toHaveCount(0);

  await grab();
  const slot = await boxOf(main(page).getByRole("button", { name: "Перенести сюда: место 3", exact: true }));
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(node(page, "1 Реле")).toBeVisible();
  await expect(node(page, "2 Записывать")).toBeFocused();
  // Перенос — не щелчок: окно шага не открылось
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("убрать шаг с ветками: вопрос называет, что уйдёт", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await node(page, "3 Ждать событие").focus();
  await page.keyboard.press("Delete");
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("2");
  await ask.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(node(page, "3 Ждать событие")).toBeVisible();
  await page.keyboard.press("Delete");
  await ask
    .getByRole("button", { name: /^Убрать/ })
    .last()
    .click();
  await expect(node(page, "3")).toHaveCount(0);
  await expect(node(page, "2 Реле")).toBeFocused();
});

test("событие, условие, связь и запуск меняют в окнах; всё уходит на сервер", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${NIGHT}`);
  await node(page, "Вход устройства · Датчик двери · сработал").click();
  const event = dialog(page, "Событие 2");
  await expect(event.getByRole("combobox", { name: "Вид события 2" })).toBeVisible();
  await event.getByRole("button", { name: "Убрать событие" }).click();
  await expect(node(page, "Вход устройства")).toHaveCount(0);

  await main(page)
    .getByRole("combobox", { name: "Добавить условие", exact: true })
    .selectOption({ label: "Камера пишет в архив" });
  await dialog(page, "Новое условие 2").getByRole("button", { name: "Добавить условие" }).click();
  await main(page).getByRole("button", { name: "Связь условий…" }).click();
  const logic = dialog(page, "Условия: все или любое");
  await logic.getByRole("button", { name: "Правило выполняется, если верно любое условие" }).click();
  await logic.getByRole("button", { name: "Изменить связь условий" }).click();
  await expect(main(page).locator(".rch-box.p-cond")).toContainText("Выполнено любое условие");
  await more(page, "Действия с условием 2").click();
  await page.getByRole("menuitem", { name: "Убрать условие" }).click();
  await expect(node(page, "камера «Главный вход» на охране")).toBeFocused();

  await main(page).getByRole("button", { name: "Настроить запуск…" }).click();
  await expect(dialog(page, "Запуск")).toBeVisible();
  await dialog(page, "Запуск").getByRole("button", { name: "Отмена", exact: true }).click();
  await apply(page);
  const rule = await ruleOf(stand.url, NIGHT);
  expect(rule.triggers).toHaveLength(1);
  expect(rule.conditions).toHaveLength(1);
});

test("новое правило: пустая схема, событие и действие — без перехода в список", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Правило", exact: true }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Далее" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Создать правило" }).click();
  await expect(main(page).locator(".rch-node.bad")).toContainText(["событие не выбрано", "действие не выбрано"]);
  await main(page)
    .getByRole("combobox", { name: "Добавить событие", exact: true })
    .selectOption({ label: "Детектор: движение" });
  const event = dialog(page, "Новое событие 1");
  await expect(event.getByRole("status")).not.toBeEmpty();
  await event.getByRole("button", { name: "Добавить событие" }).click();
  await main(page)
    .getByRole("combobox", { name: "Добавить действие", exact: true })
    .selectOption({ label: "Прервать выполнение" });
  await expect(main(page).locator(".rch-ed")).toContainText("Прервать выполнение");
  await expect(main(page).locator(".rch-node.bad")).toHaveCount(1);
  await expect(undo(page)).toBeEnabled();
});

const MONDAY = "70000006-0000-4000-8000-000000000000";
// Поля, которые пишет только сервер
const OWN = "id createdAt createdBy changedAt changedBy auto mute order version status".split(" ");
/** Правило изменил другой администратор, пока окно открыто; ждём, когда консоль его перечитает */
async function another(page: Page, url: string, id: string, change: (rule: Foreign) => object) {
  const at = `${url}/rules/${id}`;
  const rule = (await (await fetch(at)).json()) as Foreign;
  const reread = page.waitForResponse((r) => r.url() === `${url}/rules`);
  const headers = { "Content-Type": "application/json", "If-Match": `"${rule.version}"` };
  const kept = Object.entries(rule).filter(([key]) => !OWN.includes(key));
  const body = { ...Object.fromEntries(kept), ...change(rule) };
  const res = await fetch(at, { method: "PUT", headers, body: JSON.stringify(body) });
  expect(res.ok, await res.text()).toBe(true);
  await reread;
}
interface Foreign {
  version: string;
  steps: Step[];
  triggers: Step[];
}

test("устройство в окне: названо по имени; Enter в поиске не закрывает окно события", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await main(page)
    .getByRole("combobox", { name: "Добавить событие", exact: true })
    .selectOption({ label: "Детектор: движение" });
  const event = dialog(page, "Новое событие 3");
  await event.getByRole("button", { name: "Выбрать камеру…" }).click();
  const pick = dialog(page, /^Выбрать/);
  await pick.getByRole("textbox").fill("Касса");
  await pick.getByRole("textbox").press("Enter");
  await expect(pick).toBeVisible();
  const camera = pick.getByRole("checkbox", { name: /^Касса/ }).first();
  await camera.click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await expect(event.getByRole("button", { name: /^Касса/ })).toBeVisible();
  await expect(event).not.toContainText("30000");
  await expect(event.getByRole("status")).toBeEmpty();
});

test("правило изменили, пока окно открыто: чужое остаётся, шаг не двоится", async ({ page, openApp, stand }) => {
  await openApp(`#rule=${SIREN}`);
  await main(page).getByRole("button", { name: "Настроить запуск…" }).click();
  const start = dialog(page, "Запуск");
  await start.getByRole("checkbox", { name: /только вручную/ }).check();
  await another(page, stand.url, SIREN, (r) => ({ steps: [{ control: "wait", sec: 9 }, ...r.steps] }));
  await expect(
    main(page)
      .locator(".rch-node")
      .filter({ hasText: /^1 Ждать/ }),
  ).toHaveCount(1);
  await start.getByRole("button", { name: "Изменить запуск" }).click();
  await expect(node(page, "1 Ждать")).toBeVisible();

  await node(page, "2 Реле").click();
  const relay = dialog(page, "Шаг 2");
  await relay.getByRole("spinbutton").first().fill("777");
  await another(page, stand.url, SIREN, (r) => ({ steps: r.steps.slice(1) }));
  await relay.getByRole("button", { name: "Изменить шаг" }).click();
  await apply(page);
  const rule = await ruleOf(stand.url, SIREN);
  // Окно видело три шага: они и остались, каждый — один раз
  expect(named(rule.steps)).toEqual(["wait", "output", "email", "escalate"]);
  expect(rule).toMatchObject({ runMode: "manual" });
});

test("событие убрал другой администратор, пока открыто его окно: консоль не падает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#rule=${NIGHT}`);
  await node(page, "Вход устройства · Датчик двери · сработал").click();
  const event = dialog(page, "Событие 2");
  await another(page, stand.url, NIGHT, (r) => ({ triggers: r.triggers.slice(0, 1), windowSec: 0 }));
  await expect(main(page).locator(".rch-box.p-if .rch-node")).toHaveCount(1);
  await expect(event).toBeVisible();
  await event.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(main(page).locator(".rch-box.p-if .rch-node")).toHaveCount(1);
  await expect(plan(page)).toHaveCount(0);
});

test("«Только вручную»: события остаются на схеме, и их правят", async ({ page, openApp }) => {
  await openApp(`#rule=${SIREN}`);
  await main(page).getByRole("button", { name: "Настроить запуск…" }).click();
  await dialog(page, "Запуск")
    .getByRole("checkbox", { name: /только вручную/ })
    .check();
  await dialog(page, "Запуск").getByRole("button", { name: "Изменить запуск" }).click();
  const box = main(page).locator(".rch-box.p-if");
  await expect(box).toContainText("Только вручную: события правило не запускают");
  await expect(box.locator(".rch-node")).toHaveCount(1);
  await more(page, "Действия с событием 1").click();
  await page.getByRole("menuitem", { name: "Убрать событие" }).click();
  await expect(box.locator(".rch-node.bad")).toContainText("событие не выбрано");
  // Щелчок по пустому узлу открывает тот же список, что «+ Событие»
  await box.locator(".rch-node.bad").click();
  await page.locator(".cbx-o").filter({ hasText: "Детектор: движение" }).click();
  await expect(dialog(page, "Новое событие 1")).toBeVisible();
});

test("запуск по расписанию без дней: причина у узла и в списке", async ({ page, openApp }) => {
  await openApp(`#rule=${MONDAY}`);
  await node(page, "По расписанию").click();
  const start = dialog(page, "Запуск");
  const days = start.getByRole("group", { name: "Дни запуска" }).getByRole("button", { pressed: true });
  while (await days.count()) await days.first().click();
  await start.getByRole("button", { name: "Изменить запуск" }).click();
  const why = "Задать в расписании дни недели и время запуска";
  await expect(node(page, "По расписанию")).toContainText(why);
  await look(page, "Список").click();
  await expect(main(page).locator(".rl-wrong")).toContainText(why);
});

test("«Перенести…»: Esc отменяет и после щелчка мимо; шаг убрали — переносить нечего", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  const here = main(page).getByRole("button", { name: /^Перенести сюда/ });
  const start = async () => {
    await more(page, "Действия с шагом 2").click();
    await page.getByRole("menuitem", { name: "Перенести…" }).click();
    await expect(here.first()).toBeVisible();
  };
  await start();
  await main(page)
    .locator(".rch-hint")
    .click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Escape");
  await expect(here).toHaveCount(0);
  await start();
  await node(page, "1 Записывать").focus();
  await page.keyboard.press("Delete");
  await expect(node(page, "1 Реле")).toBeVisible();
  await expect(here).toHaveCount(0);
});

test("Ctrl+Z меняет ход, только когда он на экране", async ({ page, openApp }) => {
  await openApp(`#rule=${SIREN}`);
  await plus(page, "1").selectOption({ label: "Прервать выполнение" });
  await expect(node(page, "2 Реле")).toBeVisible();
  await page.getByRole("tab", { name: /^Запуски/ }).click();
  await page.keyboard.press("ControlOrMeta+Z");
  await page.getByRole("tab", { name: "Настройка" }).click();
  await expect(node(page, "2 Реле")).toBeVisible();
  await expect(undo(page)).toBeEnabled();
});

test("правило удаляют: Ctrl+Z его уже не меняет", async ({ page, openApp }) => {
  await openApp(`#rule=${SIREN}`);
  await plus(page, "1").selectOption({ label: "Прервать выполнение" });
  await expect(node(page, "2 Реле")).toBeVisible();
  await page.getByRole("treeitem", { name: "Сирена по двери" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить…", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  // Идёт отсчёт до удаления: карточка на месте, но править её нельзя
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(plus(page, "1")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Z");
  await page.getByRole("button", { name: "Отменить", exact: true }).last().click();
  await expect(plus(page, "1")).toBeVisible();
  await expect(node(page, "2 Реле")).toBeVisible();
});

test("без права править схема только показывает", async ({ page, openApp }) => {
  await page.route("**/reference", async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { capabilities: { operations: string[] } };
    body.capabilities.operations = body.capabilities.operations.filter((op) => op !== "putRule");
    await route.fulfill({ response: answer, json: body });
  });
  await openApp(`#rule=${NIGHT}`);
  await expect(main(page).locator(".rch .rch-node").first()).toBeVisible();
  await expect(main(page).locator(".rch-ed")).toHaveCount(0);
  await expect(main(page).locator(".rch-slot, .st-add")).toHaveCount(0);
  // Узел ведёт в строку списка: подробности там
  await main(page).locator(".rch .rch-node").filter({ hasText: "2 Реле" }).click();
  await expect(look(page, "Список")).toBeChecked();
});

test("схему вправо не прокручивают: 1366, 1024 и 768", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  for (const width of [1366, 1024, 768]) {
    await page.setViewportSize({ width, height: 700 });
    await expect
      .poll(() =>
        main(page)
          .locator(".rch-ed")
          .evaluate((x: { scrollWidth: number; clientWidth: number }) => x.scrollWidth - x.clientWidth),
      )
      .toBeLessThanOrEqual(0);
  }
});

async function boxOf(at: Locator) {
  const box = await at.boundingBox();
  if (!box) throw new Error("Элемента нет на экране");
  return box;
}

// И-66: из двух соседних шагов план всегда называл переехавшим верхний
for (const [how, step, by, said] of [
  ["вверх", 2, "Выше", /Действие 1.*перемещено с позиции 2 на 1/],
  ["вниз", 1, "Ниже", /Действие 2.*перемещено с позиции 1 на 2/],
] as const)
  test(`шаг перенесли ${how}: план называет его, а не соседний`, async ({ page, openApp }) => {
    await openApp(`#rule=${NIGHT}`);
    await look(page, "Список").click();
    await main(page)
      .getByRole("button", { name: new RegExp(`^${by}.* ${String(step)}$`) })
      .click();
    await plan(page).click();
    const rows = page.getByRole("dialog").getByRole("row").filter({ hasText: "перемещено" });
    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveText(said);
    await expect(rows).toContainText(step === 2 ? "Реле" : "Записывать");
  });

test("шаг с веткой перенесли, потом исправили ветку: план называет его, а не соседний", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await look(page, "Список").click();
  await main(page).getByRole("button", { name: "Выше пункт 3", exact: true }).click();
  await main(page).getByRole("button", { name: "Убрать пункт 2Б.1", exact: true }).click();
  await plan(page).click();
  const rows = page.getByRole("dialog").getByRole("row").filter({ hasText: "перемещено" });
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveText(/Шаг 2Ждать событие.*перемещено с позиции 3 на 2/);
});

test("шаг перенесли на схеме: план называет его, а не соседний", async ({ page, openApp }) => {
  await openApp(`#rule=${NIGHT}`);
  await more(page, "Действия с шагом 2").click();
  await page.getByRole("menuitem", { name: "Перенести…" }).click();
  await main(page).getByRole("button", { name: "Перенести сюда: место 1", exact: true }).click();
  await plan(page).click();
  const rows = page.getByRole("dialog").getByRole("row").filter({ hasText: "перемещено" });
  await expect(rows).toHaveText(/Действие 1.*Реле.*перемещено с позиции 2 на 1/);
});
