import type { Page } from "@playwright/test";
import { type Api, expect, test, type Unit } from "./goal.ts";

// Цель пользователя: «хочу, чтобы реле двери включало правило», путь — от самого реле. Реле системы СКУД «Управлять
// реле» не слушается: сервер такого правила не примет. Консоль сама ставит действие, которое это реле умеет.

interface Rule {
  id: string;
  version: string;
  name: string;
  steps: { action?: string; target?: { include: { uid: string }[] } | null; params?: Record<string, unknown> }[];
}

interface Template {
  type?: string;
  model?: string;
  name?: string;
  operations?: string[];
}
const listOf = (u: Unit, name: string) => {
  const own = u.properties[name];
  return Array.isArray(own) ? (own as unknown[]) : [];
};

/** От реле до сохранённого правила с первой его командой: путь один и у старого реле, и у нового. */
async function ruleFrom(page: Page, api: Api, go: (hash?: string) => Promise<void>, relay: Unit) {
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
  expect(listOf(relay, "operations")).toContain(operation);

  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  await expect
    .poll(async () => (await rules()).find((r) => r.name === name)?.steps, { message: "шаг правила на сервере" })
    .toMatchObject([{ action: "unit", target: { include: [{ uid: relay.uid }] }, params: { operation } }]);
}

test("правило включает реле системы СКУД", async ({ page, api, go }) => {
  await api.need("listRules", "createRule", "deleteObjects");
  // Реле СКУД узнают по своим командам: у обычного реле свойства operations нет
  await ruleFrom(page, api, go, await api.pick("relay", (u) => listOf(u, "operations").length > 0));
});

// «К двери подключили ещё одно реле, пусть его включает правило»: реле заводят в консоли, и команды у него есть сразу
test("новое реле системы СКУД заводят под дверью, и правило даёт ему команду", async ({ page, api, go }) => {
  await api.need("createUnits", "listRules", "createRule", "deleteObjects");
  // Система СКУД, у шаблона реле которой есть команды, и её дверь
  const root = await api.pick("acfa", (u) =>
    listOf(u, "unitOptions").some((x) => (x as Template).type === "relay" && (x as Template).operations?.length),
  );
  const template = (listOf(root, "unitOptions") as Template[]).find((x) => x.type === "relay" && x.operations?.length);
  const door = await api.pick("acfa_lock", (u) => u.parentId === root.uid);
  const name = api.mark("Реле сирены");
  const relays = () => api.units("kind=relay&limit=200");
  await api.removeNew(
    "реле",
    relays,
    (u) => u.uid,
    (u) => u.name === name,
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );

  await go(`#node=${encodeURIComponent(door.uid)}`);
  await page.getByRole("button", { name: "Добавить единицу", exact: true }).click();
  const window = page.getByRole("dialog", { name: "Добавить единицу СКУД" });
  await window.getByRole("button", { name: /^Реле/ }).click();
  await window.getByRole("button", { name: "Далее" }).click();
  await window.getByLabel("Имя").fill(name);
  await window.getByLabel("Шаблон").selectOption({ label: template?.name ?? template?.model ?? "" });
  await window.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByText(`${name} добавлен`)).toBeVisible();
  const made = (await relays()).find((u) => u.name === name);
  expect(made).toMatchObject({
    parentId: door.uid,
    properties: { model: template?.model, operations: template?.operations },
  });
  await ruleFrom(page, api, go, made as Unit);
});
