import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Ход сценария правят в карточке (из прототипа 159, контракт 0.85.0). В старой консоли его нет
test.use({ ui: "new" });
const SCENARIO = "70000002-0000-4000-8000-000000000000";
const OPEN = `#opt=${encodeURIComponent(`rule|${SCENARIO}`)}`;

const flow = (page: Page) => page.getByRole("region", { name: "Ход сценария" });
const scheme = (page: Page) => page.getByRole("region", { name: "Ход сценария" });
const item = (page: Page, n: string) => page.getByRole("group", { name: `Пункт ${n}`, exact: true });
const what = (page: Page, n: string) => page.getByRole("combobox", { name: `Что делает пункт ${n}`, exact: true });
const outcome = (page: Page, n: string, name: string) =>
  page.getByRole("combobox", { name: `Пункт ${n}, исход «${name}»`, exact: true });
const adds = (page: Page) => flow(page).getByRole("combobox", { name: "Добавить задание" });
const chosen = (list: Locator) => list.locator("option:checked");
async function open(page: Page, openApp: (query?: string, fixture?: string) => Promise<void>) {
  await openApp(OPEN, "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("treeitem", { name: /Код по спецификации/ }).click();
  await expect(chosen(what(page, "1"))).toHaveText("Написать код");
}
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(dialog).toHaveCount(0);
}
const stepsOf = async (url: string) =>
  ((await (await fetch(`${url}/rules/${SCENARIO}`)).json()) as { steps: Record<string, unknown>[] }).steps;

test("задание, исход, параметры и срок: правка уходит на сервер", async ({ page, openApp, stand }) => {
  await open(page, openApp);
  await adds(page).last().selectOption({ label: "Проверить правку" });
  await expect(chosen(what(page, "3"))).toHaveText("Проверить правку");
  // Исходы — только те, что объявило задание; без ветки «успех» продолжает, остальные кончают сбоем
  await item(page, "3").getByRole("button", { name: "Настроить исходы" }).click();
  await expect(chosen(outcome(page, "3", "успех"))).toHaveText("Продолжить сценарий");
  await expect(chosen(outcome(page, "3", "отклонено"))).toHaveText("Закончить сценарий со сбоем");
  await outcome(page, "3", "отклонено").selectOption({ label: "Продолжить сценарий" });
  await item(page, "3").getByRole("button", { name: "Параметры" }).click();
  await item(page, "3").getByLabel("Уровень").fill("3");
  await item(page, "3").getByLabel("Ждать не дольше, мин").fill("1.5");
  await apply(page);
  expect((await stepsOf(stand.url))[2]).toEqual({
    control: "runWork",
    kind: "work-step-judge",
    on: { rejected: [] },
    params: { level: 3 },
    timeoutSec: 90,
  });
});

test("план: исход, параметр и срок — словами; открыть исходы — не правка", async ({ page, openApp }) => {
  await open(page, openApp);
  await item(page, "1").getByRole("button", { name: "Настроить исходы" }).click();
  await expect(outcome(page, "1", "сбой")).toBeVisible();
  const plan = page.getByRole("button", { name: /^Показать план/ });
  await expect(plan).toHaveCount(0);
  await outcome(page, "1", "сбой").selectOption({ label: "Продолжить сценарий" });
  await item(page, "1").getByRole("button", { name: "Параметры" }).click();
  await item(page, "1").getByLabel("Ждать не дольше, мин").fill("2");
  await item(page, "2.1").getByRole("button", { name: "Параметры: 1" }).click();
  await item(page, "2.1").getByLabel("Уровень").fill("3");
  await plan.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("ждать не дольше 2 мин, сбой: Продолжить сценарий");
  await expect(dialog).toContainText("сбой: Закончить сценарий со сбоем");
  await expect(dialog).toContainText("Уровень: 3");
});

test("пустая ветка и пустой повтор: причина видна, применить нельзя", async ({ page, openApp }) => {
  await open(page, openApp);
  await item(page, "1").getByRole("button", { name: "Настроить исходы" }).click();
  await outcome(page, "1", "сбой").selectOption({ label: "Выполнить задания или действия" });
  await expect(page.getByText("В ветке исхода не выбрано, что выполнить").first()).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  // Ветка «г» — первый список внутри пункта 1
  await adds(page).first().selectOption({ label: "Разобрать затык" });
  await expect(chosen(what(page, "1г.1"))).toHaveText("Разобрать затык");
  await expect(page.getByText("В ветке исхода не выбрано, что выполнить")).toHaveCount(0);

  await adds(page).last().selectOption({ label: "Повторять задания и действия" });
  await expect(page.getByText("Внутри повтора нет пунктов").first()).toBeVisible();
  // В повторе второго повтора не предлагают, а переходы раундов — только там
  const inner = page.getByRole("group", { name: "в каждом раунде" }).last().getByRole("combobox");
  await expect(inner.locator("option", { hasText: "Повторять задания и действия" })).toHaveCount(0);
  await expect(inner.locator("option", { hasText: "Закончить повтор" })).toHaveCount(1);
  await expect(adds(page).last().locator("option", { hasText: "Закончить повтор" })).toHaveCount(0);
});

test("готовое задание — в повтор и обратно", async ({ page, openApp, stand }) => {
  await open(page, openApp);
  await page.getByRole("button", { name: "В повтор: пункт 1", exact: true }).click();
  await expect(chosen(what(page, "1.1"))).toHaveText("Написать код");
  await expect(chosen(what(page, "1.2"))).toHaveText("Проверить правку");
  await page.getByRole("button", { name: "Из повтора: пункт 1.1", exact: true }).click();
  await expect(chosen(what(page, "1"))).toHaveText("Написать код");
  // Правку вернули — применять нечего
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  // Вынесенный пункт теряет переходы раундов, вложенные задания остаются
  await page.getByRole("button", { name: "Из повтора: пункт 2.1", exact: true }).click();
  await page.getByRole("button", { name: "Убрать", exact: true }).click();
  await apply(page);
  expect(await stepsOf(stand.url)).toEqual([
    { control: "runWork", kind: "work-step-write" },
    {
      control: "runWork",
      kind: "work-step-judge",
      params: { level: 2 },
      on: {
        rejected: [{ control: "runWork", kind: "work-step-write" }],
        stagnation: [{ control: "runWork", kind: "work-step-triage" }],
      },
    },
  ]);
});

test("другое задание: исход, которого у него нет, уходит с вопросом", async ({ page, openApp }) => {
  await open(page, openApp);
  await what(page, "2.1").selectOption({ label: "Написать код" });
  const question = page.getByRole("dialog", { name: "Убрать вложенное?" });
  await expect(question).toContainText("2 вложенных пункта");
  await question.getByRole("button", { name: "Отмена" }).click();
  await expect(chosen(what(page, "2.1"))).toHaveText("Проверить правку");
  await what(page, "2.1").selectOption({ label: "Написать код" });
  await question.getByRole("button", { name: "Убрать" }).click();
  await expect(outcome(page, "2.1", "успех")).toHaveValue("break");
  await expect(outcome(page, "2.1", "отклонено")).toHaveCount(0);
});

test("значение вернули — применять нечего", async ({ page, openApp }) => {
  await open(page, openApp);
  const plan = page.getByRole("button", { name: /^Показать план/ });
  const judge = item(page, "2.1");
  await judge.getByRole("button", { name: "Параметры: 1" }).click();
  for (const v of ["", "2"]) await judge.getByLabel("Уровень").fill(v);
  await expect(plan).toHaveCount(0);
  await judge.getByLabel("Ждать не дольше, мин").fill("5");
  await expect(plan).toHaveCount(1);
  await judge.getByLabel("Ждать не дольше, мин").fill("");
  await expect(plan).toHaveCount(0);
  await outcome(page, "2.1", "успех").selectOption({ label: "Продолжить сценарий" });
  await expect(plan).toHaveCount(1);
  await outcome(page, "2.1", "успех").selectOption({ label: "Закончить повтор" });
  await expect(plan).toHaveCount(0);
});

test("фокус остаётся на пункте, открытые исходы идут за ним; перестановка — на сервере", async ({
  page,
  openApp,
  stand,
}) => {
  await open(page, openApp);
  await what(page, "1").focus();
  await what(page, "1").selectOption({ label: "Разобрать затык" });
  await expect(chosen(what(page, "1"))).toHaveText("Разобрать затык");
  await expect(what(page, "1")).toBeFocused();
  await item(page, "1").getByRole("button", { name: "Настроить исходы" }).click();
  await page.getByRole("button", { name: "Ниже пункт 1", exact: true }).click();
  await expect(outcome(page, "2", "сбой")).toBeVisible();
  await expect(page.getByRole("button", { name: "Выше пункт 2", exact: true })).toBeFocused();
  await apply(page);
  expect((await stepsOf(stand.url)).map((s) => s["kind"] ?? s["control"])).toEqual(["loop", "work-step-triage"]);
});

test("выключенный сценарий с незаконченной веткой тоже не применяют", async ({ page, openApp }) => {
  await open(page, openApp);
  await page.getByRole("switch", { name: "Включён" }).click();
  await item(page, "1").getByRole("button", { name: "Настроить исходы" }).click();
  await outcome(page, "1", "сбой").selectOption({ label: "Выполнить задания или действия" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await expect(page.getByRole("dialog")).toContainText("даже выключенным");
});

test("вопрос оператору в сценарии: без {камера}, с заданием в ветке", async ({ page, openApp, stand }) => {
  await open(page, openApp);
  await adds(page).last().selectOption({ label: "Спросить оператора" });
  await expect(item(page, "3").getByRole("textbox").first()).toHaveValue("Продолжить сценарий?");
  await page
    .getByRole("group", { name: "если подтвердил" })
    .getByRole("combobox")
    .last()
    .selectOption("w:work-step-write");
  await expect(chosen(what(page, "3А.1"))).toHaveText("Написать код");
  await item(page, "3").getByRole("combobox", { name: /роль/i }).selectOption({ label: "Администратор" });
  await apply(page);
  expect((await stepsOf(stand.url))[2]).toMatchObject({
    control: "ask",
    text: "Продолжить сценарий?",
    yes: [{ control: "runWork", kind: "work-step-write" }],
  });
});

test("из повтора нет выхода: предупреждение в ходе и в плане, пока не выбрали «Закончить повтор»", async ({
  page,
  openApp,
}) => {
  await open(page, openApp);
  const warning = flow(page).getByRole("note").filter({ hasText: "В повторе нет пункта «Закончить повтор»" });
  const exhausted = page.getByRole("combobox", { name: "Пункт 2, раунды кончились", exact: true });
  // Выхода нет, но после раундов сценарий идёт дальше — сбоя нет
  await outcome(page, "2.1", "успех").selectOption({ label: "Продолжить сценарий" });
  await expect(chosen(outcome(page, "2.1", "успех"))).toHaveText("Продолжить сценарий");
  await expect(warning).toHaveCount(0);
  await exhausted.selectOption({ label: "Закончить сценарий со сбоем" });
  await page.getByRole("dialog").getByRole("button", { name: "Убрать", exact: true }).click();
  await expect(warning).toBeVisible();
  // Предупреждение, а не запрет
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("сценарий закончится со сбоем");
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeEnabled();
  await dialog.getByRole("button", { name: "Назад" }).click();
  await outcome(page, "2.1", "успех").selectOption({ label: "Закончить повтор" });
  await expect(warning).toHaveCount(0);
});

test.describe("схема — вид по умолчанию", () => {
  test.use({ look: "asIs" });

  test("схема показывает тот же ход и ту же неприменённую правку", async ({ page, openApp }) => {
    await openApp(OPEN, "agents");
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    await page.getByRole("treeitem", { name: /Код по спецификации/ }).click();
    await page.getByRole("radio", { name: "Список" }).click();
    await page.getByRole("button", { name: "Ниже пункт 1", exact: true }).click();
    await page.getByRole("radio", { name: "Схема" }).click();
    // Повтор встал первым
    await expect(scheme(page)).toContainText("1 Повторять не больше 3 раундов");
    await expect(scheme(page)).toContainText("если раунды кончились");
    await expect(scheme(page)).toContainText("Начать следующий раунд");
    // Схему вправо не прокручивают
    const spare = await page.evaluate<number>(
      `(() => { const x = document.querySelector(".rch"); return x.scrollWidth - x.clientWidth; })()`,
    );
    expect(spare).toBe(0);
    // Номера — те же, что в списке
    await scheme(page).getByRole("button", { name: "1.1б.1 Задание «Написать код»" }).click();
    await expect(page.getByRole("dialog", { name: "Пункт 1.1б.1" })).toBeVisible();
    await page.keyboard.press("Escape");
    await scheme(page).getByRole("button", { name: "Действия с пунктом 1.1", exact: true }).click();
    await page.getByRole("menuitem", { name: "Открыть задание" }).click();
    await expect(page.getByRole("textbox", { name: "Имя", exact: true })).toHaveValue("Проверить правку");
  });

  test("без права править: схема и переход к заданию работают", async ({ page, openApp }) => {
    await page.route("**/reference", async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { capabilities: { operations: string[] } };
      body.capabilities.operations = body.capabilities.operations.filter((op) => op !== "putRule");
      await route.fulfill({ response: res, json: body });
    });
    await openApp(OPEN, "agents");
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    await page.getByRole("treeitem", { name: /Код по спецификации/ }).click();
    await expect(scheme(page).getByRole("combobox")).toHaveCount(0);
    await scheme(page).getByRole("button", { name: "2.1 Задание «Проверить правку»" }).click();
    await expect(what(page, "2.1")).toBeDisabled();
    await item(page, "2.1").getByRole("link", { name: "Открыть задание" }).click();
    await expect(page.getByRole("textbox", { name: "Имя", exact: true })).toHaveValue("Проверить правку");
  });
});
