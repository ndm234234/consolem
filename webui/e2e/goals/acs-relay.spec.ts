import { expect, test } from "./goal.ts";

// Цель пользователя: «хочу, чтобы реле двери включало правило», путь — от самого реле. Реле системы СКУД «Управлять
// реле» не слушается: сервер такого правила не примет. Консоль сама ставит действие, которое это реле умеет.

interface Rule {
  id: string;
  version: string;
  name: string;
  steps: { action?: string; target?: { include: { uid: string }[] } | null; params?: Record<string, unknown> }[];
}

test("правило включает реле системы СКУД", async ({ page, api, go }) => {
  await api.need("listRules", "createRule", "deleteObjects");
  // Реле СКУД узнают по своим командам: у обычного реле свойства operations нет
  const operations = (u: { properties: Record<string, unknown> }) => u.properties["operations"];
  const relay = await api.pick("relay", (u) => {
    const own = operations(u);
    return Array.isArray(own) && own.length > 0;
  });
  const rules = async () => (await api.get<{ items: Rule[] }>("/rules")).items;
  const name = api.mark("Реле двери");
  await api.removeNew(
    "правило",
    rules,
    (r) => r.id,
    (r) => r.name === name,
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );

  await go(`#node=${encodeURIComponent(relay.uid)}`);
  await page.locator("main").getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Создать правило с этим реле…" }).click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await wizard.getByRole("radio", { name: /Вручную/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill(name);
  // Правило цели ничего не запускает: на чужом сервере реле настоящее
  await page.getByRole("radio", { name: "Выключено" }).click();
  const command = page.getByRole("combobox", { name: "Команда", exact: true });
  await expect(command.locator("option")).not.toHaveCount(1);
  await command.selectOption({ index: 1 });
  const operation = await command.inputValue();
  expect(operations(relay)).toContain(operation);

  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  await expect
    .poll(async () => (await rules()).find((r) => r.name === name)?.steps, { message: "шаг правила на сервере" })
    .toMatchObject([{ action: "unit", target: { include: [{ uid: relay.uid }] }, params: { operation } }]);
});
