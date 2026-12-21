import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Права и автоматизация: расхождения со старой консолью, которые нашёл обходчик двух консолей
test.use({ ui: "new" });
const open = async (page: Page, ...path: string[]) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  for (const name of path) await page.getByRole("treeitem").filter({ hasText: name }).first().click();
};
const main = (page: Page) => page.locator("main");

test("«Сравнить роли»: классы папки — в порядке колонок, класс объекта — «Видеостена»", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Охрана");
  await main(page)
    .getByRole("button", { name: /^Сравнить роли/ })
    .click();
  const table = main(page).locator("table.acc-cmp");
  await expect(table.getByRole("row").filter({ hasText: /^\s*Входные группы/ })).toContainText(
    "Камеры: Просмотр · Реле: Состояние · СКУД: Просмотр",
  );
  await expect(table.getByRole("row").filter({ hasText: "Видеостена · Склады/Сервер — КПП" })).toContainText(
    "Видеостена: Управление",
  );
});

test("роль: снятая роль ставит «●» на вкладку «Назначения»", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Охрана");
  await main(page)
    .getByRole("tab", { name: /^Назначения/ })
    .click();
  const tab = main(page).getByRole("tab", { name: /^Назначения/ });
  await expect(tab).not.toContainText("●");
  await main(page).getByRole("button", { name: "Снять", exact: true }).nth(1).click();
  // Других ролей у пользователя нет: ответ по умолчанию — «Оставить без ролей»
  await page.getByRole("dialog").getByRole("button", { name: "Снять роль" }).click();
  await expect(tab).toContainText("●");
});

test("пользователи: фильтр никого не оставил — полоса на месте, выбирать некого, действий нет", async ({
  page,
  openApp,
}) => {
  await openApp();
  await open(page, "Пользователи");
  const bar = main(page).getByRole("toolbar", { name: "Действия над выбранными" });
  await expect(bar.getByRole("button", { name: /^Выбрать всех найденных/ })).toBeVisible();
  await main(page).getByRole("button", { name: "Фильтр списка" }).click();
  await main(page).getByLabel("Роль", { exact: true }).selectOption({ label: "Диспетчер (старая)" });
  await expect(main(page).getByText("Таких пользователей нет")).toBeVisible();
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button")).toHaveCount(0);
});

test("«Проверка»: исправленное в черновике — «решено в черновике»", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem", { name: /^Проверка \d+$/ }).click();
  await main(page).getByRole("button", { name: "Выключить", exact: true }).first().click();
  await expect(main(page).getByText("решено в черновике").first()).toBeVisible();
});

test("правило: «Настройка прав пользователей» — имя выбора уровня", async ({ page, openApp }) => {
  await openApp();
  await open(page, "Охрана");
  await expect(main(page).getByRole("combobox", { name: "Настройка прав пользователей" })).toBeVisible();
});

test("расписание в окне: «Расписание «Ночь» не сохранено» — с пробелом", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: "Режимы" }).first().click();
  await main(page).getByRole("button", { name: "Изменить…", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Круглосуточно" }).check();
  await expect(dialog).toContainText("Расписание «Ночь» не сохранено");
});

test("режим «Включить…» на 8 часов: срок без запаса на расхождение часов, как запишет консоль", async ({
  page,
  openApp,
}) => {
  // Начало часа и 10 с: 8 часов без 30 с — :59, а не :00
  const hour = 3_600_000;
  await page.clock.install({ time: Math.floor(Date.now() / hour) * hour + 10_000 });
  await openApp();
  await page.getByRole("tab", { name: "Автоматизация", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: "Режимы" }).first().click();
  await main(page).getByRole("button", { name: "Включить…", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "8 часов" }).check();
  await expect(dialog).toContainText(/До \d\d:59 (завтра )?действует/);
  await dialog.getByRole("radio", { name: "2 часа" }).check();
  await expect(dialog).toContainText(/До \d\d:00 (завтра )?действует/);
});

const rule = async (page: Page, name: string) => {
  await page.getByRole("tab", { name: "Автоматизация", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: name }).first().click();
};

test("общие сведения правила: в плане домен — по имени, а чужой домен назван у поля", async ({ page, openApp }) => {
  await openApp();
  await rule(page, "Охрана входа ночью");
  await main(page)
    .getByRole("tab", { name: /^Общие/ })
    .click();
  await main(page).getByLabel("Домен", { exact: true }).selectOption({ label: "Домен 2" });
  await expect(main(page)).toContainText("Объекты правила находятся в домене «Домен 1». Выберите его");
  await expect(main(page)).toContainText("Объекты правила находятся в другом домене, не в домене правила");
  await main(page)
    .getByRole("button", { name: /^Показать план/ })
    .first()
    .click();
  const row = page.getByRole("dialog").getByRole("row").filter({ hasText: "Домен 2" });
  await expect(row).toContainText("Домен 1");
});

test("копия правила: порядок на событие виден, копия — последней, без стрелок", async ({ page, openApp }) => {
  await openApp();
  await rule(page, "Охрана входа ночью");
  await main(page).getByRole("button", { name: /^Ещё/ }).first().click();
  await page.getByRole("menuitem", { name: "Дублировать" }).click();
  const order = main(page).getByRole("group", { name: "Порядок выполнения" });
  await expect(order).toContainText("На это событие также реагируют ещё 2 правила");
  await expect(order.getByRole("listitem").last()).toContainText("Охрана входа ночью (копия)");
  await expect(order.getByRole("button", { name: "Выполнять раньше" })).toBeDisabled();
});

// Правило из карточки объекта: событие или действие объекта встаёт в шаблон так же, как в старой
const unit = (n: number) => `${n}-0000-4000-8000-000000000000`;
const newRule = (page: Page) => page.getByRole("dialog", { name: "Новое правило" });

test("датчик: событие входа в шаблоне с движением — вторым событием, а не в движение", async ({ page, openApp }) => {
  await openApp(`#node=${unit(30000323)}&tab=gen`);
  await main(page).getByRole("button", { name: /^Ещё/ }).first().click();
  await page.getByRole("menuitem", { name: /Создать правило по событию/ }).click();
  const dialog = newRule(page);
  await expect(dialog).toContainText("событие «Вход устройства · Дверь склада · сработал» добавлено как 1-е");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog).toContainText("Консоль уже добавила событие. Действие нужно выбрать самому");
  await dialog.getByRole("radio", { name: /^Дверь открыта ночью/ }).check();
  await expect(dialog).toContainText("«Дверь склада» подставлено в событие 1");
  await dialog.getByRole("radio", { name: /^Движение — запись/ }).check();
  await expect(dialog).toContainText("событие «Вход устройства · Дверь склада · сработал» добавлено как 2-е");
  await dialog.getByRole("button", { name: "Создать правило" }).click();
  await expect(main(page)).toContainText(
    "Если детектор: движение и Вход устройства · Дверь склада · сработал (в пределах 30 с)",
  );
});

test("реле СКУД: правило с командой единицы видно в карточке", async ({ page, openApp }) => {
  await openApp(`#node=${unit(30000088)}&tab=gen`);
  await expect(main(page)).toContainText("Правила автоматизации (1)");
  await expect(main(page)).toContainText("Открыть шлагбаум — действие «Команда»");
  await openApp(`#node=${unit(30000056)}&tab=gen`);
  await expect(main(page)).toContainText("Охрана входа ночью — действие «Реле · выход 2 · импульс 500 мс»");
});

test("камера: «Правило с записью…» вручную — запись на 10 мин, «Отмена» — сразу назад", async ({ page, openApp }) => {
  await openApp(`#node=${unit(30000013)}&tab=rec`);
  await main(page)
    .getByRole("button", { name: /Правило с записью/ })
    .click();
  const dialog = newRule(page);
  await dialog.getByRole("radio", { name: /^Вручную/ }).check();
  await expect(dialog).toContainText(
    "Консоль подставила камеру. действие «Записывать · Главный вход · 10 мин» добавлено как 1-е",
  );
  await expect(dialog).not.toContainText("Консоль не добавила событие");
  await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page).toHaveURL(/tab=rec/);
});

test("детектор: «Добавить камеру к правилу» — только правила с его событием", async ({ page, openApp }) => {
  await openApp(`#node=${unit(30000016)}`);
  await main(page).locator(".tab").filter({ hasText: "Автоматизация" }).first().click();
  // С прототипа 153 (старая 6d99eea1) — пункт меню «Новое правило»
  await main(page).getByRole("button", { name: "Новое правило" }).click();
  await page.getByRole("menuitem", { name: /^Добавить камеру к правилу, которое уже есть/ }).click();
  const dialog = page.getByRole("dialog", { name: "Добавить камеру к правилу" });
  await expect(dialog).toContainText("Охрана входа ночью");
  await expect(dialog).not.toContainText("Тревога на периметре");
});

test("новое правило из камеры второго домена: домен — её, а не первый в списке", async ({ page, openApp }) => {
  await openApp(`#node=${unit(30000121)}&tab=rec`);
  await main(page).getByRole("combobox", { name: "Режим записи" }).selectOption({ label: "Только по правилу" });
  await main(page).getByRole("button", { name: "Создать правило" }).click();
  const dialog = newRule(page);
  await dialog.getByRole("radio", { name: /^Вручную/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("radio", { name: /^С нуля/ }).check();
  await expect(dialog).toContainText("Без шаблона. Консоль уже добавила действие. Его можно изменить");
  await dialog.getByRole("button", { name: "Создать правило" }).click();
  await main(page).getByRole("tab", { name: "Общие" }).click();
  await expect(main(page).getByLabel("Домен", { exact: true }).locator("option:checked")).toHaveText("Домен 2");
});

test("новое правило без объекта: первый домен; выбранный домен виден в плане", async ({ page, openApp }) => {
  await openApp("#app=rules");
  await rule(page, "Охрана входа ночью");
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  const dialog = newRule(page);
  await dialog.getByRole("radio", { name: /^Вручную/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("radio", { name: /^С нуля/ }).check();
  await expect(dialog).toContainText("Пустое правило. Действие нужно выбрать самому");
  await dialog.getByRole("button", { name: "Создать правило" }).click();
  await main(page).getByRole("tab", { name: "Общие" }).click();
  const domain = main(page).getByLabel("Домен", { exact: true });
  await expect(domain.locator("option:checked")).toHaveText("Домен 1");
  await expect(main(page)).toContainText("В правиле могут быть объекты с любых серверов этого домена.");
  await domain.selectOption({ label: "Домен 2" });
  await main(page)
    .getByRole("button", { name: /^Показать план/ })
    .first()
    .click();
  await expect(page.getByRole("dialog").getByRole("row").filter({ hasText: "Домен 2" })).toContainText("Домен 1");
});
