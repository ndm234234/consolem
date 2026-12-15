import type { Page } from "@playwright/test";
import { expect, skipCountdown, test } from "../stand.ts";

test.use({ ui: "new" });

const DOMAIN = "10000001-0000-4000-8000-000000000000";
type Body = Record<string, unknown> & { version: string };

async function read<T>(url: string): Promise<T> {
  return (await (await fetch(url)).json()) as T;
}
/** Правка другого администратора. */
async function write(method: string, url: string, version: string, body: object) {
  const type = method === "PATCH" && url.includes("/units/") ? "application/merge-patch+json" : "application/json";
  const headers = { "Content-Type": type, "If-Match": `"${version}"` };
  const res = await fetch(url, { method, headers, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
}
const find = async (url: string, path: string, name: string) => {
  const { items } = await read<{ items: (Body & { id: string })[] }>(`${url}${path}`);
  const item = items.find((x) => x["name"] === name);
  if (!item) throw new Error(`Нет «${name}»`);
  return item;
};
/** Поля, которые принимает запись. */
const without = (item: object, ...fields: string[]) =>
  Object.fromEntries(Object.entries(item).filter(([key]) => !fields.includes(key)));
async function turnOff(url: string, { id, version }: { id: string; version: string }) {
  const { done } = (await (
    await fetch(`${url}/rules/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(),
        items: [{ ruleId: id, version, set: { enabled: false } }],
      }),
    })
  ).json()) as { done: unknown[] };
  expect(done).toHaveLength(1);
}
async function openRule(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("treeitem", { name }).click();
}

test("шаблон PDF: «Применить» не откатывает чужую правку другого поля", async ({ page, openApp, stand }) => {
  const url = `${stand.url}/units/${DOMAIN}`;
  await openApp("#opt=export");
  await page.getByLabel("Ориентация").selectOption({ label: "Альбомная" });
  const { version } = await read<Body>(url);
  await write("PATCH", url, version, { properties: { export: { fontSize: 20 } } });
  await expect(page.getByLabel("Размер")).toHaveValue("20");
  await page.getByRole("button", { name: "Применить" }).click();
  await expect(page.getByText("Не применено")).toBeHidden();
  const { properties } = await read<{ properties: { export: object } }>(url);
  expect(properties.export).toMatchObject({ fontSize: 20, orientation: "landscape" });
});

test("ключ лицензии: мастер не затирает чужую правку лимитов", async ({ page, openApp, stand }) => {
  const url = `${stand.url}/licenses/keys`;
  interface Key extends Body {
    id: string;
    domainIds: string[];
    features: { code: string; domains: { domainId: string; limit: number | null }[] }[];
  }
  const key = async () => (await read<{ items: Key[] }>(url)).items[0];
  await openApp("#opt=lic");
  await page.getByRole("button", { name: "Домены и лимиты…" }).first().click();
  const before = await key();
  if (!before) throw new Error("Нет ключа");
  const domainId = before.domainIds[1] ?? "";
  const reread = page.waitForResponse((r) => r.url() === url && r.request().method() === "GET");
  await write("PATCH", `${url}/${before.id}`, before.version, { limits: [{ domainId, feature: "cameras", limit: 7 }] });
  // Экран за окном уже перечитал ключи
  await reread;
  const dialog = page.getByRole("dialog");
  for (const name of ["Далее", "Далее", "Сохранить"]) await dialog.getByRole("button", { name }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const cameras = (await key())?.features.find((f) => f.code === "cameras");
  expect(cameras?.domains.find((d) => d.domainId === domainId)?.limit).toBe(7);
});

test("правило: чужая правка другого поля не мешает применить свою", async ({ page, openApp, stand }) => {
  await openApp();
  await openRule(page, "Сирена по двери");
  await page.getByLabel("Запусков в минуту").fill("9");
  const rule = await find(stand.url, "/rules", "Сирена по двери");
  const reread = page.waitForResponse((r) => r.url() === `${stand.url}/rules`);
  await turnOff(stand.url, rule);
  await reread;
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Правило применено/)).toBeVisible();
  expect(await find(stand.url, "/rules", "Сирена по двери")).toMatchObject({ ratePerMinute: 9, enabled: false });
});

test("план ассистента: правило изменили, пока план ждал, — отказ", async ({ page, openApp, stand }) => {
  const name = "Охрана входа ночью";
  await openApp();
  await page.getByRole("button", { name: "Ассистент" }).click();
  const dock = page.getByRole("complementary", { name: "Ассистент" });
  await dock.getByRole("textbox").fill(`в правиле ${name} убери шаг`);
  await dock.getByRole("textbox").press("Enter");
  await expect(dock.getByText(/выпадает/).first()).toBeVisible();
  // Нажатие вне панели закрывает её
  await openRule(page, name);
  await turnOff(stand.url, await find(stand.url, "/rules", name));
  const changed = await find(stand.url, "/rules", name);
  await expect(page.locator("main").getByRole("radio", { name: "Выключено" })).toBeChecked();
  await page.getByRole("button", { name: /Ассистент|Ждёт ответа/ }).click();
  await dock.getByRole("button", { name: "Применить" }).click();
  await expect(dock.getByText(/объект изменился/)).toBeVisible();
  await expect(dock.getByRole("button", { name: "Спросить заново" })).toBeVisible();
  expect(await find(stand.url, "/rules", name)).toEqual(changed);
});

test("расписание: чужая правка другого поля не мешает сохранить свою", async ({ page, openApp, stand }) => {
  await openApp();
  await openRule(page, "Расписания");
  await page.getByRole("treeitem", { name: "Рабочие дни" }).click();
  await page.getByRole("button", { name: "сб: добавить интервал" }).click();
  const schedule = await find(stand.url, "/schedules", "Рабочие дни");
  const body = without(schedule, "id", "version", "builtin", "order");
  await write("PUT", `${stand.url}/schedules/${schedule.id}`, schedule.version, { ...body, name: "Будни" });
  await expect(page.getByRole("heading", { name: /^Будни/ })).toBeVisible();
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Расписание «Будни»: сохранено")).toBeVisible();
  const week = (await find(stand.url, "/schedules", "Будни"))["week"] as unknown[][];
  expect(week[5]).toHaveLength(1);
});

test("режимы: два удаления подряд — удалены оба", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  await openRule(page, "Режимы");
  for (const name of ["Ночь", "Выходной"]) {
    await page.getByRole("row", { name }).getByRole("button", { name: "Удалить режим" }).click();
    const ask = page.getByRole("dialog");
    await ask.getByRole("textbox").fill("1");
    await ask.getByRole("button", { name: /Удалить/ }).click();
  }
  await skipCountdown(page);
  const names = async () => (await read<{ items: { name: string }[] }>(`${stand.url}/modes`)).items.map((m) => m.name);
  await expect.poll(names).toEqual(["Обслуживание", "Рабочее время"]);
});

test("сработало одно правило — запуски остальных не перечитываются", async ({ page, openApp, stand }) => {
  await openApp();
  await openRule(page, "Обзор");
  await page.waitForLoadState("networkidle");
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/rules\/[^/]+\/fires/.test(r.url())) asked.push(r.url());
  });
  const rule = await find(stand.url, "/rules", "Открыть шлагбаум");
  await fetch(`${stand.url}/rules/${rule.id}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idempotencyKey: crypto.randomUUID() }),
  });
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(asked.filter((url) => !url.includes(rule.id))).toEqual([]);
});

test("новое правило: расписание правят в окне, правило не теряется", async ({ page, openApp, stand }) => {
  await openApp();
  await openRule(page, "Обзор");
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /Вручную/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("radio", { name: /Открыть шлагбаум/ }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill("Въезд ночью");
  await page.getByLabel("Добавить условие").selectOption({ label: "Время" });
  await page.getByLabel("Расписание условия 1", { exact: true }).selectOption({ label: "Рабочие дни" });
  await page.getByRole("button", { name: "Изменить…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "сб: добавить интервал" }).click();
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel("Название")).toHaveValue("Въезд ночью");
  const week = (await find(stand.url, "/schedules", "Рабочие дни"))["week"] as unknown[][];
  expect(week[5]).toHaveLength(1);
});

test("экспорт: повтор после обрыва — тот же ключ; пароль не переживает уход из раздела", async ({ page, openApp }) => {
  // Записи стенда — по три часа из четырёх: в четвёртый выгружать нечего, и кнопка выключена
  const cell = 4 * 3_600_000;
  await page.clock.install({ time: Math.floor(Date.now() / cell) * cell - cell / 2 });
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  await page.locator(".exp-ti input").first().check();
  await page.keyboard.press("Escape");
  const keys: string[] = [];
  await page.route("**/exports", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push((route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey);
    await route.abort();
  });
  const password = page.getByLabel("Пароль");
  await password.fill("secret-1");
  const start = page.locator(".main-actions").getByRole("button", { name: "Экспорт" });
  for (const n of [1, 2]) {
    await start.click();
    await expect.poll(() => keys.length).toBe(n);
  }
  expect(keys[0]).toBe(keys[1]);

  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await expect(password).toHaveValue("");
});
