import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 159: сценарии и задания. Сборка прототипа — на месте общей:
// CONSOLEM_PROTO=159 vite build --mode e2e --outDir dist/e2e; файл на время прогона — в e2e/react/
test.use({ ui: "new" });
const add = (page: Page) => page.getByRole("combobox", { name: "Добавить задание" });
async function optionsOf(list: Locator) {
  await expect(list.locator("option", { hasText: "Отчёт" })).toHaveCount(1);
  return (await list.locator("option").allTextContents()).join();
}
async function pick(list: Locator, label: string) {
  await optionsOf(list);
  await list.selectOption({ label });
}
const bar = (page: Page) => page.locator(".bk-foot");

test("повтор: пустой не применить, в повторе повтора нет, у кончившихся раундов — выбор", async ({ page, openApp }) => {
  await openApp("#auto=scenario|agt.research");
  expect(await optionsOf(add(page).last())).toContain("Повторять задания и действия");
  await pick(add(page).last(), "Повторять задания и действия");
  await expect(bar(page)).toContainText("пункты внутри повтора");
  await expect(bar(page).getByRole("button", { name: "Применить" })).toBeDisabled();
  expect(await optionsOf(add(page).first())).not.toContain("Повторять");
  await pick(add(page).first(), "Слияние и публикация");
  await expect(bar(page)).not.toContainText("Заполнить");
  const out = page.getByRole("combobox", { name: "Пункт 4, раунды кончились" });
  await expect(out).toHaveValue("");
  await out.selectOption({ label: "Продолжить сценарий" });
  await expect(out).toHaveValue("go");
  await bar(page).getByRole("button", { name: "Применить" }).click();
  await expect(bar(page)).toHaveCount(0);
});

test("подсказки: о повторе — пока повтора нет, о поле запуска — у параметров задания", async ({ page, openApp }) => {
  await openApp("#auto=overview");
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: "Сценарий", exact: true }).click();
  const loop = page.getByText("Чтобы при неудаче попробовать ещё раз");
  await expect(loop).toBeVisible();
  await pick(add(page), "Повторять задания и действия");
  await expect(loop).toHaveCount(0);
  await pick(add(page).first(), "Автор кода");
  await page.getByRole("button", { name: "Параметры", exact: true }).click();
  await expect(page.getByText("Чтобы задавать значение при каждом запуске")).toBeVisible();
  await page.getByRole("button", { name: "Поле", exact: true }).click();
  await page.getByRole("textbox", { name: "Поле 1: имя" }).fill("Описание");
  await expect(page.getByText("имя поля в скобках: {Описание}")).toBeVisible();
});

test("готовые задания — в повтор и обратно, без повторного добавления", async ({ page, openApp }) => {
  await openApp("#auto=scenario|agt.research");
  const what = (n: string) => page.getByRole("combobox", { name: `Что делает пункт ${n}`, exact: true });
  await page.getByRole("button", { name: "В повтор: пункт 1" }).click();
  await page.getByRole("button", { name: "В повтор: пункт 2" }).click();
  await expect(what("1.1").locator("option:checked")).toHaveText("Сбор источников");
  await expect(what("1.2").locator("option:checked")).toHaveText("Проверка утверждений");
  await expect(what("2").locator("option:checked")).toHaveText("Отчёт");
  // Внутри повтора «В повтор» нет
  await expect(page.getByRole("button", { name: /^В повтор: пункт 1\./ })).toHaveCount(0);
  await page.getByRole("button", { name: "Из повтора: пункт 1.2" }).click();
  await expect(what("2").locator("option:checked")).toHaveText("Проверка утверждений");
  await page.getByRole("button", { name: "Из повтора: пункт 1.1" }).click();
  await expect(page.getByText("В каждом раунде")).toHaveCount(0);
  // Всё вернулось на место: менять нечего
  await expect(bar(page)).toHaveCount(0);
});

test("исходы — у задания, а не у действия", async ({ page, openApp }) => {
  await openApp("#auto=scenario|agt.codegen");
  const merge = page.getByRole("group", { name: "Пункт 2", exact: true });
  await expect(merge.getByRole("button", { name: "Настроить исходы" })).toBeVisible();
  const mail = page.getByRole("group", { name: "Пункт 3", exact: true });
  await expect(mail).toBeVisible();
  await expect(mail.getByRole("button", { name: "Настроить исходы" })).toHaveCount(0);
});

test("запуск: отменить целиком; выключенный сценарий — «Ждёт»", async ({ page, openApp }) => {
  await openApp("#auto=scenario|agt.codegen&tab=runs");
  await page.getByRole("button", { name: "Отменить запуск…" }).click();
  await page.getByRole("button", { name: "Отменить запуск", exact: true }).click();
  await expect(page.getByRole("button", { name: /Экспорт журнала в CSV/ })).toContainText("Отменён");
  await page.getByRole("treeitem", { name: /Правка инструмента/ }).click();
  await page.getByRole("tab", { name: /Запуски/ }).click();
  await expect(page.getByText("Сценарий выключен, поэтому запуск не начался")).toBeVisible();
});

test("новый сценарий: без имени, кода и хода не создать", async ({ page, openApp }) => {
  await openApp("#auto=overview");
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: "Сценарий", exact: true }).click();
  await expect(bar(page)).toContainText("код, ход сценария");
  await page.getByLabel("Код", { exact: true }).fill("agt.codegen");
  await expect(bar(page)).toContainText("этот уже занят");
  await page.getByLabel("Код", { exact: true }).fill("agt.mine");
  await pick(add(page), "Отчёт");
  await bar(page).getByRole("button", { name: "Создать", exact: true }).click();
  await expect(page.getByRole("treeitem", { name: /Сценарий без имени/ })).toBeVisible();
});

test("ветка без выбора: не применить; другое задание убирает чужие исходы с вопросом", async ({ page, openApp }) => {
  await openApp("#auto=scenario|agt.codegen");
  const judge = page.getByRole("combobox", { name: "Что делает пункт 1.3", exact: true });
  await expect(page.getByRole("combobox", { name: "Пункт 1.3, исход «нет прогресса»" })).toBeVisible();
  await judge.selectOption({ label: "Сборка и тесты" });
  await page.getByRole("button", { name: "Убрать", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Пункт 1.3, исход «нет прогресса»" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Пункт 1.2, исход «сбой»" }).selectOption("steps");
  await expect(bar(page)).toContainText("что выполнить в ветке исхода");
  await expect(bar(page).getByRole("button", { name: "Применить" })).toBeDisabled();
});

test("поле запуска в теме письма принято; «Сбросить» возвращает значения списка", async ({ page, openApp }) => {
  await openApp("#auto=scenario|agt.codegen");
  await page.getByRole("textbox", { name: "Тема" }).fill("Готово: {Ветка}");
  await page.getByRole("heading", { name: "Код по спецификации" }).click();
  await expect(bar(page).getByRole("button", { name: "Применить" })).toBeEnabled();
  const list = page.getByRole("textbox", { name: "Поле 3: значения" });
  await list.fill("Обычная, Высокая, Строгая");
  await bar(page).getByRole("button", { name: "Сбросить" }).click();
  await expect(list).toHaveValue("Обычная, Высокая");
});

for (const state of ["empty", "many", "long"])
  test(`состояние ${state}: раздел, библиотека и карточка открыты без ошибок`, async ({ page, openApp }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openApp(`?state=${state}#auto=library`);
    await expect(page.getByRole("treeitem", { name: /Сценарии/ })).toBeVisible();
    if (state !== "empty") {
      await page.goto(page.url().replace(/#.*/, "#auto=scenario|agt.codegen"));
      await expect(page.getByRole("tab", { name: "Настройка" })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
