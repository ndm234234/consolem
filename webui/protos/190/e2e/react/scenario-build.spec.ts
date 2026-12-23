import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Ход сценария на схеме (прототип 190): задания, исходы, повтор, перенос, отмена
test.use({ ui: "new", look: "asIs" });
const SCENARIO = "70000002-0000-4000-8000-000000000000";
const flow = (page: Page) => page.getByRole("region", { name: "Ход сценария" });
const node = (page: Page, text: string) => flow(page).getByRole("button", { name: text }).first();
const plus = (page: Page, n: string) =>
  flow(page).getByRole("combobox", { name: `Вставить задание или действие сюда: пункт ${n}`, exact: true });
const more = (page: Page, n: string) =>
  flow(page).getByRole("button", { name: `Действия с пунктом ${n}`, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
const stepsOf = async (url: string) =>
  ((await (await fetch(`${url}/rules/${SCENARIO}`)).json()) as { steps: Record<string, unknown>[] }).steps;

test.beforeEach(async ({ page, openApp }) => {
  await openApp(`#rule=${SCENARIO}`, "agents");
  await expect(node(page, "1 Задание «Написать код»")).toBeVisible();
});

// Цель прохода за человека: «проверять по кругу пять раз, потом ещё одна строгая проверка, отклонила — разобрать затык»
test("задание с исходом и число повторов: окна, «+» у исхода, сервер", async ({ page, stand }) => {
  await node(page, "2 Повторять").click();
  const loop = dialog(page, "Пункт 2");
  await loop.getByRole("spinbutton").first().fill("5");
  await loop.getByRole("button", { name: "Изменить пункт" }).click();
  await flow(page)
    .getByRole("combobox", { name: "Добавить задание", exact: true })
    .selectOption({ label: "Проверить правку" });
  const added = dialog(page, "Новый пункт 3");
  await added.getByRole("button", { name: "Параметры" }).click();
  await added.getByLabel("Уровень").fill("3");
  await added
    .getByRole("combobox", { name: /исход «отклонено»/ })
    .selectOption({ label: "Выполнить задания или действия" });
  await added.getByRole("button", { name: "Добавить пункт" }).click();
  // Ветка пуста: план не применить, пока её не заполнят
  await expect(flow(page)).toContainText("не выбрано, что выполнить");
  await plus(page, "3б.1").selectOption({ label: "Разобрать затык" });
  await dialog(page, "Новый пункт 3б.1").getByRole("button", { name: "Добавить пункт" }).click();
  await expect(flow(page)).not.toContainText("не выбрано, что выполнить");
  await apply(page);
  const steps = await stepsOf(stand.url);
  expect(steps).toHaveLength(3);
  expect(steps[1]).toMatchObject({ control: "loop", maxRounds: 5 });
  expect(steps[2]).toEqual({
    control: "runWork",
    kind: "work-step-judge",
    params: { level: 3 },
    on: { rejected: [{ control: "runWork", kind: "work-step-triage" }] },
  });
});

test("в повтор и из повтора; отмена возвращает прежний ход", async ({ page }) => {
  await more(page, "1").click();
  await page.getByRole("menuitem", { name: "Добавить в повтор ниже" }).click();
  await expect(node(page, "1.1 Задание «Написать код»")).toBeFocused();
  await more(page, "1.1").click();
  await page.getByRole("menuitem", { name: "Из повтора" }).click();
  await expect(node(page, "1 Задание «Написать код»")).toBeVisible();
  // Правку вернули — применять нечего
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  const undo = page.getByRole("button", { name: "Отменить правку", exact: true });
  await undo.click();
  await expect(node(page, "1.1 Задание «Написать код»")).toBeVisible();
  await undo.click();
  await expect(node(page, "1 Задание «Написать код»")).toBeVisible();
  await expect(undo).toBeDisabled();
});

test("повтор нельзя поставить в него самого; «Отмена» прекращает перенос", async ({ page }) => {
  const to = (n: string) => flow(page).getByRole("button", { name: `Перенести сюда: место ${n}`, exact: true });
  await more(page, "2").click();
  await page.getByRole("menuitem", { name: "Перенести…" }).click();
  await expect(to("2.1")).toBeDisabled();
  await expect(to("1")).toBeEnabled();
  await flow(page).getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(to("1")).toHaveCount(0);
  await expect(more(page, "2")).toBeVisible();
});

test("новый повтор: сразу не ошибка, пустой — причина и нельзя применить", async ({ page }) => {
  await flow(page)
    .getByRole("combobox", { name: "Добавить задание", exact: true })
    .selectOption({ label: "Повторять задания и действия" });
  const added = dialog(page, "Новый пункт 3");
  await expect(added.getByRole("status")).toBeEmpty();
  await added.getByRole("button", { name: "Добавить пункт" }).click();
  await expect(flow(page)).toContainText("Внутри повтора нет пунктов");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Применить/ })).toBeDisabled();
});
