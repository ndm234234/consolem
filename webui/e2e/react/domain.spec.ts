import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const SECOND = "10000002-0000-4000-8000-000000000000";
const SERVER = "20000004-0000-4000-8000-000000000000";
const units = async (url: string, query: string) =>
  ((await (await fetch(`${url}/units?limit=1000&${query}`)).json()) as { items: { name: string; domainId: string }[] })
    .items;

test("домен: плитки открывают вкладки, лицензия — по ключу", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: /Серверов/ }).click();
  await expect(page.getByPlaceholder("Имя или IP сервера…")).toBeVisible();
  await page.getByRole("button", { name: "Лицензии", exact: true }).click();
  await expect(page.locator(".lic-tb tbody tr").first()).toBeVisible();
});

test("домен: удаление домена с переносом содержимого", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${SECOND}&tab=gen`);
  const servers = (await units(stand.url, `domainId=${SECOND}&implements=vms.server/1`)).length;
  const before = (await units(stand.url, `domainId=${DOMAIN}&implements=vms.server/1`)).length;
  expect(servers).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Удалить домен" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("button", { name: "Удалить" })).toBeDisabled();
  await ask.getByRole("combobox").selectOption(DOMAIN);
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить" }).click();
  await expect(ask).toBeHidden();
  await page.clock.runFor(11_000);
  await expect(page.getByText("Домен удалён")).toBeVisible();
  expect(await units(stand.url, `domainId=${DOMAIN}&implements=vms.server/1`)).toHaveLength(before + servers);
});

test("домен: новый домен", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page.locator(".dom-acts").getByRole("button", { name: "Домен", exact: true }).click();
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Домен 5");
});

test("домен: плитки верны без перезагрузки, когда объекты создаёт и удаляет кто-то другой", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  const post = async (item: object) => {
    const res = await fetch(`${stand.url}/units`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ items: [{ domainId: DOMAIN, ...item }] }),
    });
    const { done } = (await res.clone().json()) as { done: { units: { uid: string; version: string }[] }[] };
    const made = done[0]?.units[0];
    if (!made) throw new Error(await res.text());
    return made;
  };
  const drop = async ({ uid, version }: { uid: string; version: string }) => {
    const headers = { "If-Match": `"${version}"` };
    const res = await fetch(`${stand.url}/units/${uid}`, { method: "DELETE", headers });
    expect(res.ok, await res.text()).toBe(true);
  };
  const tile = (name: string) => page.locator(".mc", { has: page.getByText(name, { exact: true }) }).locator("b");
  const names = ["Серверов", "Нераспределённых", "Служб на серверах", "Сетевых хранилищ", "Папок"];
  await expect(tile("Папок")).toHaveText(/^\d+$/);
  const was = await Promise.all(names.map(async (name) => Number(await tile(name).innerText())));
  const agree = async (more: Record<string, number>) => {
    for (const [i, name] of names.entries())
      await expect(tile(name), name).toHaveText(String((was[i] ?? 0) + (more[name] ?? 0)));
  };

  await post({ kind: "server", name: "Чужой", properties: { ip: "10.9.9.9", port: 20111 } });
  await agree({ Нераспределённых: 1 });
  const folder = await post({ kind: "folder", name: "Чужая папка", properties: {} });
  await agree({ Нераспределённых: 1, Папок: 1 });
  const service = await post({ kind: "tracker.global", parentId: SERVER, name: "Чужая служба", properties: {} });
  await agree({ Нераспределённых: 1, Папок: 1, "Служб на серверах": 1 });
  await drop(folder);
  await drop(service);
  await agree({ Нераспределённых: 1 });
});

test("домен: объект не выбран, а чужой домен встал первым по имени — открыта та же карточка", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const name = page.getByLabel("Имя", { exact: true });
  await expect(name).toHaveValue("Домен 1");
  const item = { kind: "domain", parentId: null, name: "Архив филиалов", properties: {} };
  const res = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ items: [item] }),
  });
  expect(res.ok, await res.text()).toBe(true);
  await expect(page.getByRole("treeitem", { level: 1 }).first()).toContainText(item.name);
  await expect(name).toHaveValue("Домен 1");
  await expect(page.getByRole("treeitem", { selected: true })).toContainText("Домен 1");
});

test("домен выбран в рельсе, а его удалил кто-то другой — открыты все домены, «Назад» к нему не ведёт", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const tops = page.getByRole("treeitem", { level: 1 });
  const choice = page.locator("#domainBtn");
  await choice.click();
  await page.getByRole("menuitemradio", { name: "Домен 2" }).click();
  await expect(tops).toHaveCount(1);
  await expect(tops).toContainText("Домен 2");

  const { version } = (await (await fetch(`${stand.url}/units/${SECOND}`)).json()) as { version: string };
  const headers = { "If-Match": `"${version}"` };
  const res = await fetch(`${stand.url}/units/${SECOND}?moveTo=${DOMAIN}`, { method: "DELETE", headers });
  expect(res.ok, await res.text()).toBe(true);
  const all = async () => {
    await expect(choice).toHaveText("Все домены");
    await expect(tops.first()).toContainText("Домен 1");
    await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Домен 1");
  };
  await all();
  await page.goBack();
  await all();
});

test("домен выбран в рельсе, удаляем его сами: открыт домен с его содержимым, даже если событие пришло раньше ответа", async ({
  page,
  openApp,
}) => {
  await page.clock.install();
  await openApp(`#node=${SECOND}&tab=gen`);
  const choice = page.locator("#domainBtn");
  await choice.click();
  await page.getByRole("menuitemradio", { name: "Домен 2" }).click();
  await expect(choice).toHaveText("Домен 2");

  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route(`**/units/${SECOND}?*`, async (route) => {
    const response = await route.fetch();
    if (route.request().method() === "DELETE") await held;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Удалить домен" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("combobox").selectOption({ label: "Домен 3" });
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить" }).click();
  await page.clock.runFor(11_000);
  // Домен удалён, ответа ещё нет: выбор снят по событию
  await expect(choice).toHaveText("Все домены");
  answer();
  await expect(page.getByText("Домен удалён")).toBeVisible();
  await expect(choice).toHaveText("Домен 3");
  await expect(page.getByRole("heading", { name: "Домен 3", level: 1 })).toBeVisible();
});

test("нераспределённые серверы: группа дерева, добавить выбранные", async ({ page, openApp, stand }) => {
  await openApp(`#node=unalloc:${DOMAIN}`);
  const left = async () =>
    (
      (await (await fetch(`${stand.url}/units?domainId=${DOMAIN}&implements=vms.server/1&limit=1000`)).json()) as {
        items: { properties: { allocated?: boolean } }[];
      }
    ).items.filter((u) => u.properties.allocated === false).length;
  const boxes = page.locator(".unalloc-chk input");
  await expect(boxes.first()).toBeVisible();
  const before = await left();
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await page.getByRole("button", { name: "Добавить выбранные (2)" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /совпал/ })
    .click();
  await expect(page.getByText("Добавлено серверов: 2")).toBeVisible();
  expect(await left()).toBe(before - 2);
});

test("система без признаков шага move: флагов нет, мастер не обещает ждать связи", async ({ page, openApp }) => {
  await page.route("**/reference", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { capabilities: { features: string[] } };
    body.capabilities.features = body.capabilities.features.filter((f) => !f.startsWith("move"));
    await route.fulfill({ response, json: body });
  });
  const sent: object[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname.endsWith("/operations"))
      sent.push(...(r.postDataJSON() as { items: object[] }).items);
  });
  await openApp(`#node=${DOMAIN}`);
  await page.locator(".dom-acts").getByRole("button", { name: "Серверы", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Выбрать 10.30.0.16" }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog).toContainText("Нет связи · будет добавлен");
  await dialog.getByRole("button", { name: /^Добавить 1/ }).click();
  await page.getByRole("button", { name: /совпал/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).not.toHaveProperty("checkLicense");
  expect(sent[0]).not.toHaveProperty("waitLink");
});

/** Сколько серверов домена разрешает лицензия; занято 11. */
async function licensed(page: Page, limit: () => number) {
  await page.route(/\/licenses\/keys(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as {
      items: { features: { code: string; domains: { domainId: string; limit: number | null }[] }[] }[];
    };
    for (const f of body.items.flatMap((k) => k.features).filter((x) => x.code === "servers"))
      for (const d of f.domains) if (d.domainId === DOMAIN) d.limit = limit();
    await route.fulfill({ response: answer, json: body });
  });
}

test("нераспределённые серверы: сколько мест осталось в лицензии", async ({ page, openApp }) => {
  let limit = 13;
  await licensed(page, () => limit);
  await openApp(`#node=unalloc:${DOMAIN}`);
  const main = page.getByRole("main");
  const add = main.getByRole("button", { name: /^Добавить выбранные/ });
  const few = "В лицензии осталось мест: 2. Отметить не больше 2.";
  const box = (ip: string) => main.getByRole("checkbox", { name: `Выбрать ${ip}`, exact: true });
  // 10.30.0.12 — коробка камеры: места в лицензии она не занимает
  for (const ip of ["10.30.0.13", "10.30.0.15", "10.30.0.12"]) await box(ip).check();
  await expect(add).toBeEnabled();
  await box("10.30.0.16").check();
  await expect(add).toBeDisabled();
  await expect(add).toHaveAttribute("title", few);
  await expect(main.getByRole("button", { name: /^Добавить все/ })).toHaveAttribute("title", few);

  limit = 11;
  await page.reload();
  await box("10.30.0.13").check();
  await expect(add).toBeDisabled();
  await expect(add).toHaveAttribute(
    "title",
    "В лицензии нет места для нового сервера: 11 из 11. Сначала добавить сервер в лицензию.",
  );
});

test("мастер серверов: в лицензии нет мест — причина и переход к лицензиям", async ({ page, openApp }) => {
  await licensed(page, () => 12);
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Серверы…" }).click();
  const dialog = page.getByRole("dialog");
  const box = (ip: string) => dialog.getByRole("checkbox", { name: `Выбрать ${ip}`, exact: true });
  await box("10.30.0.13").check();
  await expect(dialog.getByRole("button", { name: "Далее" })).toBeEnabled();
  await box("10.30.0.15").check();
  await expect(dialog.getByText("В лицензии осталось мест: 1. Отметить не больше 1.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Далее" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Открыть лицензии" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Лицензии");
});
