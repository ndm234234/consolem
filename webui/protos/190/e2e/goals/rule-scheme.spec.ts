import type { Page } from "@playwright/test";
import { type Api, expect, test, type Unit } from "./goal.ts";

// Цели пользователя: «когда камера видит движение, включить реле и подождать — но только пока камера на охране» и «в готовом правиле поменять действия местами и добавить паузу». Путь — весь на схеме, без списка
// (проход за человека, прототип 190). Итог — правило на сервере.
test.use({ look: "asIs" });

interface Step {
  control?: string;
  action?: string;
  sec?: number;
  target?: { include: { uid?: string }[] } | null;
  params?: Record<string, unknown>;
}
interface Rule {
  id: string;
  version: string;
  name: string;
  triggers: { event: string; target?: { include: { uid?: string }[] } | null }[];
  conditions: { kind: string; value?: unknown; target?: { include: { uid?: string }[] } | null }[];
  steps: Step[];
}
const rulesOf = async (api: Api) => (await api.get<{ items: Rule[] }>("/rules")).items;
/** Правило этой цели удалит уборка */
const own = (api: Api, name: string) =>
  api.removeNew(
    "правило",
    () => rulesOf(api),
    (r) => r.id,
    (r) => r.name === name,
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );
const window = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
/** В окне узла: открыть выбор, найти объект по имени и отметить именно его */
async function choose(page: Page, inside: string, button: RegExp, unit: Unit) {
  await window(page, inside).getByRole("button", { name: button }).click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(unit.name);
  await pick
    .getByRole("checkbox", { name: new RegExp(`^${unit.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  // Окно называет выбранное по имени, а не кодом
  await expect(window(page, inside)).toContainText(unit.name);
  await expect(window(page, inside)).not.toContainText(unit.uid.slice(0, 8));
}
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
}

test("правило с событием, условием и действиями собирают на схеме", async ({ page, api, go }) => {
  await api.need("listRules", "createRule", "deleteObjects");
  const cameras = await api.units("implements=vms.camera/1&limit=200");
  const relays = await api.units("kind=relay&limit=200");
  const alone = (list: readonly Unit[]) => list.find((u) => list.filter((x) => x.name.startsWith(u.name)).length === 1);
  const camera = alone(cameras);
  // Реле системы СКУД «Управлять реле» не слушается: у него есть свои команды
  const relay = alone(relays.filter((u) => !(u.properties["operations"] as unknown[] | undefined)?.length));
  api.absent(!camera || !relay, "нет камеры и реле с неповторимыми именами");
  if (!camera || !relay) return;
  const name = api.mark("Движение у входа");
  await own(api, name);

  await go();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Правило", exact: true }).first().click();
  const wizard = window(page, "Новое правило");
  await wizard.getByRole("radio", { name: /^По событию/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill(name);
  // Правило цели ничего не запускает: на чужом сервере реле настоящее
  await page.getByRole("radio", { name: "Выключено" }).click();

  const main = page.locator("#main");
  const add = (label: string) => main.getByRole("combobox", { name: label, exact: true });
  await add("Добавить событие").selectOption({ label: "Детектор: движение" });
  await choose(page, "Новое событие 1", /^Выбрать камеру/, camera);
  await window(page, "Новое событие 1").getByRole("button", { name: "Добавить событие" }).click();
  await add("Добавить условие").selectOption("armed");
  await choose(page, "Новое условие 1", /^Выбрать/, camera);
  await window(page, "Новое условие 1").getByRole("button", { name: "Добавить условие" }).click();
  await add("Добавить действие").selectOption("u:output");
  await choose(page, "Новый шаг 1", /^Выбрать реле/, relay);
  await window(page, "Новый шаг 1").getByRole("button", { name: "Добавить шаг" }).click();
  await add("Добавить действие").selectOption({ label: "Ждать" });
  await window(page, "Новый шаг 2").getByRole("spinbutton").first().fill("10");
  await window(page, "Новый шаг 2").getByRole("button", { name: "Добавить шаг" }).click();
  await apply(page);

  await expect(page.getByText("Правило создано:")).toBeVisible();
  const at = { include: [{ uid: camera.uid }] };
  await expect
    .poll(async () => (await rulesOf(api)).find((r) => r.name === name))
    .toMatchObject({
      triggers: [{ event: "motion", target: at }],
      conditions: [{ kind: "armed", value: true, target: at }],
      steps: [
        { action: "output", target: { include: [{ uid: relay.uid }] } },
        { control: "wait", sec: 10 },
      ],
    });
});

test("в готовом правиле действия меняют местами и добавляют паузу", async ({ page, api, go }) => {
  await api.need("listRules", "createRule", "putRule", "deleteObjects");
  const name = api.mark("Порядок действий");
  await own(api, name);
  const [sample] = await rulesOf(api);
  api.absent(!sample, "нет правила, по которому сделать своё");
  if (!sample) return;
  const pause = (sec: number) => ({ control: "wait", sec });
  const made = await api.send<Rule>("POST", "/rules", {
    ...writable(sample),
    name,
    enabled: false,
    start: "manual",
    triggers: [],
    conditions: [],
    steps: [pause(3), pause(4)],
  });

  await go(`#rule=${made.id}`);
  const main = page.locator("#main");
  const node = (text: RegExp) => main.locator(".rch-ed .rch-node").filter({ hasText: text });
  await main.getByRole("button", { name: "Действия с шагом 2", exact: true }).click();
  await page.getByRole("menuitem", { name: "Перенести…" }).click();
  await main.getByRole("button", { name: "Перенести сюда: место 1", exact: true }).click();
  await expect(node(/^1 Ждать 4 с/)).toBeVisible();
  await main
    .getByRole("combobox", { name: "Вставить действие сюда: шаг 2", exact: true })
    .selectOption({ label: "Ждать" });
  await window(page, "Новый шаг 2").getByRole("spinbutton").first().fill("5");
  await window(page, "Новый шаг 2").getByRole("button", { name: "Добавить шаг" }).click();
  await apply(page);
  await expect
    .poll(async () => (await rulesOf(api)).find((r) => r.id === made.id)?.steps)
    .toEqual([pause(4), pause(5), pause(3)]);
});

/** Поля, которые пишет только сервер, в запрос не идут */
function writable(rule: Rule) {
  const server = "id createdAt createdBy changedAt changedBy auto mute order version status".split(" ");
  return Object.fromEntries(Object.entries(rule).filter(([key]) => !server.includes(key)));
}
