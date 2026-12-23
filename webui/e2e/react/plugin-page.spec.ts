import type { Page } from "@playwright/test";
import { expect, startStand, test } from "../stand.ts";

interface Unit {
  uid: string;
  name: string;
  properties: Record<string, unknown>;
}
test.use({ ui: "new" });
const KEYPAD = "30000306-0000-4000-8000-000000000000";
const CONTROLLER = "30000294-0000-4000-8000-000000000000";
const inPage = (page: Page) => page.frameLocator("iframe");
const codeLength = (page: Page) => inPage(page).getByLabel("Длина кода");
const readUnit = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
const sensors = async (url: string) => {
  const list = (await (await fetch(`${url}/units?parentId=${CONTROLLER}`)).json()) as { items: Unit[] };
  return list.items.map((u) => u.name);
};

test("своя страница: изменить, применить, отменить — страница показывает то же, что консоль", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${KEYPAD}`);
  const length = codeLength(page);
  await expect(length).toHaveValue("6");
  // Страница стенда — с происхождения консоли, поэтому доступа к консоли у неё нет
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts allow-forms");

  await length.fill("7");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("cell", { name: "Длина кода", exact: true })).toBeVisible();
  await plan.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  expect((await readUnit(stand.url, KEYPAD)).properties["code_length"]).toBe(7);
  await expect(length).toHaveValue("7");

  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(length).toHaveValue("6");

  await length.fill("8");
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(length).toHaveValue("6");
});

test("своя страница: ошибка ввода не даёт показать план", async ({ page, openApp }) => {
  await openApp(`#node=${KEYPAD}`);
  await codeLength(page).fill("7");
  await codeLength(page).fill("99");
  const showPlan = page.getByRole("button", { name: /Показать план/ });
  await expect(showPlan).toHaveAttribute("title", /^Страница нашла ошибку ввода/);
  await expect(showPlan).toBeDisabled();
  await codeLength(page).fill("5");
  await expect(page.getByRole("button", { name: /Показать план/ })).toBeEnabled();
});

test("«Все параметры»: тот же черновик, рамка не загружается заново; отказ сервера видит и страница", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${KEYPAD}`);
  await codeLength(page).fill("7");
  let loads = 0;
  page.on("request", (r) => {
    if (r.url().includes("/setup/index.html")) loads++;
  });
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await expect(page.getByLabel("Длина кода")).toHaveValue("7");
  await page.getByLabel("Длина кода").fill("8");
  await page.getByLabel("Блокировать после попыток").fill("99");
  await page.getByRole("button", { name: "Вернуться к настройке" }).click();
  await expect(codeLength(page)).toHaveValue("8");
  expect(loads).toBe(0);

  await page.getByRole("button", { name: /Показать план/ }).click();
  // Окно плана называет отказ и остаётся; под ним — список полей, которых на странице нет
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("alert").getByRole("listitem")).toHaveText([/Блокировать после попыток/]);
  await plan.getByRole("button", { name: "Назад" }).click();
  await expect(page.getByText("Сервер не примет поля, которых нет на странице")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Блокировать после попыток" })).toBeVisible();
  // Щелчок по отказу ведёт в «Все параметры»: на странице такого поля нет
  await page.getByRole("button", { name: /Показать план/ }).click();
  await plan
    .getByRole("alert")
    .getByRole("button", { name: /Блокировать после попыток/ })
    .click();
  await expect(page.getByLabel("Блокировать после попыток")).toBeFocused();
});

test("мост: добавить и удалить датчик — шагами плана, удаление — с вопросом консоли", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${KEYPAD}`);
  const frame = inPage(page);
  const was = await sensors(stand.url);
  await frame.getByRole("button", { name: "Добавить датчик" }).click();
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();

  await frame.getByRole("listitem").filter({ hasText: "Датчик окна" }).getByRole("button", { name: "Удалить" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Спрашивает страница вида «Клавиатура».");
  await expect(ask).toContainText("«Датчик окна» — ");
  await expect(ask.getByRole("button", { name: "Отменить" })).toBeFocused();
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить" }).click();
  expect(await sensors(stand.url)).toEqual(was);

  await codeLength(page).fill("8");
  await page.getByRole("button", { name: "Показать план (3)" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("cell", { name: "Удалить «Датчик окна»", exact: true })).toBeVisible();
  await plan.getByRole("button", { name: "Применить (3)" }).click();
  await expect(page.getByText(/^Применено: .*: 3 изменения/)).toBeVisible();
  const now = await sensors(stand.url);
  expect(now).not.toContain("Датчик окна");
  expect(now).toHaveLength(was.length);
  expect((await readUnit(stand.url, KEYPAD)).properties["code_length"]).toBe(8);
});

test("мост: команда чужому объекту — с вопросом консоли; ссылка открывает объект", async ({ page, openApp }) => {
  await openApp(`#node=${KEYPAD}`);
  const frame = inPage(page);
  let commands = 0;
  page.on("request", (r) => {
    if (r.url().includes("/actions/ARM")) commands++;
  });
  await frame.getByRole("button", { name: "Поставить на охрану" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("button").last().click();
  // Вопрос страницы вопроса консоли не заменяет
  await expect(ask).toContainText("для объекта, который не входит в её объект");
  expect(commands).toBe(0);
  await ask.getByRole("button").last().click();
  await expect(frame.getByText("Контроллер на охране.")).toBeVisible();
  expect(commands).toBe(1);

  await frame.getByText("Парковка").first().click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Парковка");
});

test("страница не открылась — причина, форма по схеме и «Загрузить страницу снова»", async ({ page, openApp }) => {
  let url = "/evil.html";
  await page.route("**/setup-ui", async (route) => {
    const { origin } = new URL(page.url());
    await route.fulfill({ json: { url: `${origin}${url}`, expiresAt: "2030-01-01T00:00:00Z", readOnly: false } });
  });
  await openApp(`#node=${KEYPAD}`);
  await expect(page.getByText("то же происхождение, что у консоли")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByLabel("Блокировать после попыток")).toBeVisible();

  url = `/webui/dist/e2e/api/plugins/security_controller/setup/index.html`;
  await page.getByRole("button", { name: "Загрузить страницу снова" }).click();
  await expect(codeLength(page)).toHaveValue("6");
});

test("настоящая страница — с другого происхождения: работает, а до консоли не дотянется", async ({ page, openApp }) => {
  const door = await startStand(["--page"]);
  try {
    const url = `${door.url}/api/plugins/security_controller/setup/index.html`;
    await page.route("**/setup-ui", (route) =>
      route.fulfill({ json: { url, expiresAt: "2030-01-01T00:00:00Z", readOnly: false } }),
    );
    await openApp(`#node=${KEYPAD}`);
    await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts allow-forms allow-same-origin");
    await codeLength(page).fill("7");
    await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
    const touch = inPage(page).locator("body").evaluate("parent.document.title");
    await expect(touch).rejects.toThrow(/cross-origin|Permission denied/);
    // Чужое окно, даже со знакомым протоколом, черновик не меняет
    await page.evaluate(
      'postMessage({ proto: "setup/1", type: "change", patch: { code_length: 4, beep: true } }, "*")',
    );
    await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  } finally {
    door.stop();
  }
});

test("только просмотр: поля страницы не меняются", async ({ page, openApp }) => {
  await page.route("**/setup-ui", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ json: { ...((await answer.json()) as object), readOnly: true } });
  });
  await openApp(`#node=${KEYPAD}`);
  await expect(page.getByText("У вас есть только право на просмотр")).toBeVisible();
  await expect(codeLength(page)).toBeDisabled();
});

test("страница плагина в новой вкладке — ссылкой", async ({ page, openApp }) => {
  await openApp(`#node=${CONTROLLER}`);
  await expect(page.getByRole("link", { name: "Страница плагина" })).toHaveAttribute("href", /id=30000294/);
});

test("смена языка и темы: страница их видит", async ({ page, openApp }) => {
  await openApp(`#node=${KEYPAD}`);
  await expect(codeLength(page)).toHaveValue("6");
  const root = inPage(page).locator("html");
  await page.getByRole("button", { name: /тем/i }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: /Пользователь/ }).click();
  await page.getByRole("combobox", { name: "Язык" }).selectOption("en");
  await expect(inPage(page).getByLabel("Code length")).toHaveValue("6");
});

test("своя страница раздела: во всю ширину, команда — с вопросом, ссылка открывает объект", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "agents", freezeClock: false }),
  });
  await page.reload();
  await page.getByRole("tab", { name: "Очередь задач" }).click();
  await expect(page.getByRole("heading", { name: "Очередь задач" })).toBeVisible();
  const frame = inPage(page);
  await frame.getByRole("button", { name: "Запустить" }).first().click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Спрашивает страница раздела «Очередь задач».");
  await ask.getByRole("button", { name: "Запустить" }).click();
  await expect(frame.getByText("Сервер принял команду.")).toBeVisible();
  await frame.getByRole("button", { name: "Недельный отчёт" }).click();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Недельный отчёт");
});

// Камера, датчик, реле, датчик ОПС: вид, объект и правило набора с ним
const IN_RULES = [
  ["camera", "30000232-0000-4000-8000-000000000000", "Обслуживание — выключить камеры входа"],
  ["sensor", "30000015-0000-4000-8000-000000000000", "Охрана входа ночью"],
  ["relay", "30000088-0000-4000-8000-000000000000", "Открыть шлагбаум"],
  ["acfa_sensor", "30000084-0000-4000-8000-000000000000", null],
] as const;
for (const [kind, uid, rule] of IN_RULES)
  test(`под своей страницей — правила объекта: ${kind}`, async ({ page, openApp }) => {
    // Своей страницы у этих видов в наборе нет: вид получает её здесь
    await page.route(/\/kinds(\?|$)/, async (route) => {
      const answer = await route.fetch();
      const body = (await answer.json()) as { items: { kind: string; setupUi?: unknown }[] };
      for (const k of body.items)
        if (k.kind === kind) k.setupUi = { mode: "iframe", protocol: "setup/1", kinds: [kind] };
      await route.fulfill({ response: answer, json: body });
    });
    await page.route(`**/units/${uid}`, async (route) => {
      const answer = await route.fetch();
      const json = { ...((await answer.json()) as Unit), capabilities: ["setupUi"] };
      await route.fulfill({ response: answer, json });
    });
    await page.route("**/setup-ui", (route) => {
      const { origin } = new URL(page.url());
      const url = `${origin}/webui/dist/e2e/api/plugins/security_controller/setup/index.html`;
      return route.fulfill({ json: { url, expiresAt: "2030-01-01T00:00:00Z", readOnly: false } });
    });
    await openApp(`#node=${uid}`);
    await expect(page.locator("iframe")).toBeVisible();
    const card = page.getByRole("region", { name: `Правила автоматизации (${rule ? 1 : 0})` });
    await expect(card).toBeVisible();
    if (!rule) return;
    await card.getByRole("button", { name: rule }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(rule);
  });
