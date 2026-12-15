import { expect, test } from "../stand.ts";

interface Unit {
  uid: string;
  name: string;
  version: string;
  properties: Record<string, unknown>;
}
test.use({ ui: "new" });
const CONTROLLER = "30000295-0000-4000-8000-000000000000";

test("форма по схеме: изменить, показать план, применить, отменить", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CONTROLLER}`);
  const read = async () => (await (await fetch(`${stand.url}/units/${CONTROLLER}`)).json()) as Unit;
  const was = (await read()).properties["ip_address"];
  const ip = page.getByLabel("IP-адрес");
  await ip.fill("192.168.7.7");
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  expect((await read()).properties["ip_address"]).toBe(was);

  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("cell", { name: "192.168.7.7" })).toBeVisible();
  await plan.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  expect((await read()).properties["ip_address"]).toBe("192.168.7.7");

  // Изменение применено: у блока «Отменить» больше нет, остаётся кнопка уведомления
  await expect(page.locator(".blk-plan")).toHaveCount(0);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(page.getByText(/^Возвращено: \d/)).toBeVisible();
  await expect(ip).toHaveValue(String(was));
  expect((await read()).properties["ip_address"]).toBe(was);
});

test("форма: правки переживают уход с объекта; чужая правка того же поля видна в плане", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CONTROLLER}`);
  await page.getByLabel("Имя", { exact: true }).fill("Моё имя");
  await page.getByRole("treeitem", { name: "Домен 1" }).click();
  await expect(page.getByText("Ещё не применено: 1 изменение")).toBeVisible();

  const unit = (await (await fetch(`${stand.url}/units/${CONTROLLER}`)).json()) as Unit;
  await fetch(`${stand.url}/units/${CONTROLLER}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "If-Match": `"${unit.version}"` },
    body: JSON.stringify({ name: "Чужое имя" }),
  });
  await page.getByRole("button", { name: "Показать все правки" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.locator(".bk-srv")).toHaveText("Чужое имя");
});

test("форма по схеме: расписание выбирают по имени, в плане — имя", async ({ page, openApp, stand }) => {
  const { items } = (await (await fetch(`${stand.url}/units?kind=test.unknown`)).json()) as { items: Unit[] };
  const uid = items[0]?.uid ?? "";
  await openApp(`#node=${uid}&form=all`);
  // Поле — на вкладке «Дополнительно»
  await page.getByRole("button", { name: "Дополнительно" }).click();
  await page.getByLabel("Расписание").selectOption("Ночь");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("cell", { name: "Ночь", exact: true })).toBeVisible();
  await plan.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: /)).toBeVisible();
  const { id } = (
    (await (await fetch(`${stand.url}/schedules`)).json()) as { items: { id: string; name: string }[] }
  ).items.find((s) => s.name === "Ночь") ?? { id: "" };
  const saved = (await (await fetch(`${stand.url}/units/${uid}`)).json()) as Unit;
  expect(saved.properties["scheduleId"]).toBe(id);
});
