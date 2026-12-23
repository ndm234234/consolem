import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Реле системы СКУД сервер в «Управлять реле» не принимает, и выключенное правило тоже: у такого реле свои команды
test.use({ ui: "new" });

const LOCK = "30000088-0000-4000-8000-000000000000";
const DOOR = "30000087-0000-4000-8000-000000000000";
const UNIT = "Команда СКУД, охраны или АСУ ТП";
const BAD = "Это реле подключено к СКУД, поэтому действие «Управлять реле» с ним не работает.";
const WHY = `${BAD} Нажать «Отменить», затем в списке действий выбрать «${UNIT}»`;

interface Rule {
  name: string;
  steps: { action: string; target: { include: { uid: string }[] } | null; params: Record<string, unknown> }[];
}
const made = async (url: string, name: string) =>
  ((await (await fetch(`${url}/rules`)).json()) as { items: Rule[] }).items.find((r) => r.name === name);

/** Новое реле под замком СКУД. Команды (operations) сервер берёт из шаблона: шаблона нет — нет и команд */
async function newRelay(url: string, name: string, properties: { model?: string }): Promise<string> {
  const res = await fetch(`${url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      idempotencyKey: crypto.randomUUID(),
      items: [{ kind: "relay", name, parentId: DOOR, properties }],
    }),
  });
  const { done } = (await res.json()) as { done: { units: { uid: string; properties: Record<string, unknown> }[] }[] };
  const unit = done[0]?.units[0];
  expect(unit?.properties["operations"]).toEqual(properties.model ? ["on", "off"] : undefined);
  return unit?.uid ?? "";
}

/** Правило вручную с одним действием «Управлять реле» */
async function relayRule(page: Page) {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /Вручную/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("radio", { name: /Открыть шлагбаум/ }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
}

test("окно «Управлять реле»: реле СКУД видно, выбрать его нельзя, строка называет причину", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRelay(stand.url, "Реле калитки", {});
  await relayRule(page);
  await page.getByRole("button", { name: "Выбрать реле…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Реле замка");
  const rows = dialog.getByRole("checkbox", { name: /^Реле замка/ });
  await expect(rows).toHaveCount(2);
  const lock = rows.filter({ hasText: WHY });
  await expect(lock).toBeDisabled();
  await lock.click({ force: true });
  await expect(lock).not.toBeChecked();
  await expect(rows.filter({ hasNotText: WHY })).toBeEnabled();

  // У реле без шаблона команд нет, но оно тоже реле СКУД
  await dialog.getByRole("textbox").fill("Реле калитки");
  await expect(dialog.getByRole("checkbox", { name: new RegExp(`^Реле калитки.*${WHY}`) })).toBeDisabled();

  // В дереве — то же
  await dialog.getByRole("textbox").fill("");
  await dialog.getByRole("button", { name: "Папки" }).click();
  const tree = dialog.getByRole("treeitem", { name: new RegExp(`^Реле замка.*${WHY}`) });
  await dialog.getByRole("treeitem", { name: /Сервер — Офис/ }).press("ArrowRight");
  await dialog.getByRole("treeitem", { name: /^Эмулятор СКУД/ }).press("ArrowRight");
  await dialog.getByRole("treeitem", { name: /^Замок 0/ }).press("ArrowRight");
  await expect(tree).toHaveAttribute("aria-disabled", "true");
  await tree.click({ force: true });
  await expect(dialog.getByRole("button", { name: "Готово" })).toBeDisabled();

  // В шаге уже есть обычное реле: реле СКУД нужно своё действие, менять это действие нельзя
  await dialog.getByRole("textbox").fill("Реле 0");
  await dialog
    .getByRole("checkbox", { name: /^Реле 0/ })
    .first()
    .check();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await page.getByRole("button", { name: "Реле 0", exact: true }).click();
  await dialog.getByRole("textbox").fill("Реле замка");
  await expect(lock).toHaveCount(0);
  await expect(rows.filter({ hasText: BAD })).toContainText(
    `Нажать «Отменить» и добавить для этого реле отдельное действие «${UNIT}»`,
  );
});

test("реле СКУД осталось в шаге после смены действия: шаг и план называют причину, выключенным не применить", async ({
  page,
  openApp,
  stand,
}) => {
  const refusals: number[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/rules") && r.status() >= 400) refusals.push(r.status());
  });
  // Кнопка «Создать правило» стоит у реле без правил: правило набора с этим реле консоль не видит
  await page.route(/\/rules(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as { items: unknown[] };
    await route.fulfill({
      response: res,
      json: { ...body, items: body.items.filter((x) => !JSON.stringify(x).includes(LOCK)) },
    });
  });
  await openApp(`#node=${LOCK}`);
  await page.getByRole("button", { name: /Создать правило с этим реле/ }).click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await wizard.getByRole("radio", { name: /Вручную/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill("Замок");
  await page.getByRole("radio", { name: "Выключено" }).click();

  // Карточка реле ставит команду СКУД: команды — самого реле
  const action = page.getByRole("combobox", { name: "Вид пункта 1" });
  await expect(action.locator("option:checked")).toHaveText(UNIT);
  await action.selectOption({ label: "Управлять реле" });
  const fact = "Действие «Управлять реле» не работает с реле, которые подключены к СКУД: Реле замка.";
  const why = `${fact} Для такого реле выбрать действие «${UNIT}»`;
  const first = page.getByRole("group", { name: "Действие 1", exact: true });
  const alert = first.getByRole("alert").filter({ hasText: fact });
  await expect(alert).toContainText(`Консоль заменит его на «${UNIT}». Реле выбирать заново не нужно.`);
  // Причина — над карточкой и у самого шага
  await expect(page.locator("main").getByText(why)).toHaveCount(2);
  const plan = page.getByRole("button", { name: /^Показать план/ });
  const dialog = page.getByRole("dialog");
  const apply = dialog.getByRole("button", { name: /^Применить/ });
  await plan.click();
  await expect(dialog).toContainText(`Нажать «Назад» и исправить ошибку. ${why}`);
  await expect(dialog).not.toContainText("После применения");
  await expect(apply).toBeDisabled();
  await dialog.getByRole("button", { name: "Назад" }).click();

  // Выбранное реле можно снять: фокус остаётся на строке, вернуть его уже нельзя
  await first.getByRole("button", { name: "Реле замка" }).click();
  await dialog.getByRole("textbox").fill("Реле замка");
  const lock = dialog.getByRole("checkbox", { name: new RegExp(`^Реле замка.*${WHY}`) });
  await expect(lock).toBeChecked();
  await expect(lock).toBeEnabled();
  await lock.press("Space");
  await expect(lock).not.toBeChecked();
  await expect(lock).toBeFocused();
  await expect(lock).toBeDisabled();
  await dialog.getByRole("button", { name: "Отменить" }).click();

  // Кнопка делает то, что советует текст: реле остаётся в шаге, команду выбирают из его собственных
  await alert.getByRole("button", { name: "Заменить действие" }).click();
  await expect(alert).toHaveCount(0);
  await expect(action.locator("option:checked")).toHaveText(UNIT);
  await expect(action).toBeFocused();
  await expect(first.getByRole("button", { name: "Реле замка" })).toBeVisible();
  await expect(page.locator("main").getByText(fact)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Включить" });
  await plan.click();
  await apply.click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  expect(await made(stand.url, "Замок")).toMatchObject({
    steps: [{ action: "unit", target: { include: [{ uid: LOCK }] }, params: { operation: "on" } }],
  });
  expect(refusals).toEqual([]);
});

test("реле СКУД рядом с обычным: кнопка выносит его в следующее действие, обычное остаётся", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Открыть шлагбаум", exact: true }).first().click();
  await page.getByRole("combobox", { name: "Вид пункта 1" }).selectOption({ label: "Управлять реле" });
  const first = page.getByRole("group", { name: "Действие 1", exact: true });
  await first.getByRole("button", { name: "Реле замка" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Реле 0");
  await dialog
    .getByRole("checkbox", { name: /^Реле 0/ })
    .first()
    .check();
  await dialog.getByRole("button", { name: "Готово" }).click();

  const alert = first.getByRole("alert").filter({ hasText: "подключены к СКУД: Реле замка." });
  await expect(alert).toContainText(`В новое действие «${UNIT}» консоль перенесёт: Реле замка. Остальное останется`);
  await alert.getByRole("button", { name: "Перенести в новое действие" }).click();
  const moved = page.getByRole("combobox", { name: "Вид пункта 2" });
  await expect(moved.locator("option:checked")).toHaveText(UNIT);
  await expect(moved).toBeFocused();
  await expect(alert).toHaveCount(0);
  await page.getByRole("combobox", { name: "Команда", exact: true }).selectOption({ label: "Выключить" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText("Правило применено:")).toBeVisible();
  const saved = (await made(stand.url, "Открыть шлагбаум")) as unknown as {
    steps: { action: string; target?: { include: { uid: string }[] } }[];
  };
  expect(saved.steps.map((x) => x.action)).toEqual(["output", "unit", "runrule"]);
  expect(saved.steps[0]?.target?.include.map((x) => x.uid)).not.toContain(LOCK);
  expect(saved.steps[1]).toMatchObject({ target: { include: [{ uid: LOCK }] }, params: { operation: "off" } });
});

test("меню дерева у реле СКУД: правило начинается с его команды, шаблон с реле не занимает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${LOCK}`);
  await page.getByRole("treeitem", { name: /Реле замка/, selected: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Создать правило с этим реле…" }).click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await expect(wizard).toContainText("действие «Команда · Реле замка» добавлено как 1-е");
  await wizard.getByRole("radio", { name: /Вручную/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /Открыть шлагбаум/ }).check();
  await expect(wizard).toContainText("добавлено как 2-е");

  // Новое реле СКУД — так же, и правило с ним можно закончить: команды сервер взял из шаблона
  await wizard.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("button", { name: "Не создавать" }).click();
  const fresh = await newRelay(stand.url, "Реле калитки", { model: "tmpl.relay" });
  await page.goto(new URL(`#node=${fresh}`, page.url()).href);
  await page.getByRole("button", { name: "Создать правило с этим реле…" }).click();
  await expect(wizard).toContainText("действие «Команда · Реле калитки» добавлено как 1-е");
  await wizard.getByRole("radio", { name: /Вручную/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill("Калитка");
  const command = page.getByRole("combobox", { name: "Команда", exact: true });
  await expect(command.locator("option:enabled").filter({ hasText: /^(Включить|Выключить)$/ })).toHaveCount(2);
  await command.selectOption({ label: "Включить" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  expect(await made(stand.url, "Калитка")).toMatchObject({
    steps: [{ action: "unit", target: { include: [{ uid: fresh }] }, params: { operation: "on" } }],
  });
});
