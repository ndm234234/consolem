import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Domain {
  uid: string;
  name: string;
  status?: { link?: string };
  properties: {
    keep?: { eventsDays?: number };
    alarm?: { domainEvents?: string[] };
    ntp?: { server?: string | null };
    export?: { orientation?: string; fontSize?: number; blocks?: unknown };
  };
}
interface Key {
  serial: string;
  domainIds: string[];
  features: { code: string; domains: { domainId: string; limit: number | null }[] }[];
}

test("политика: запись сразу, «Отменить»", async ({ page, openApp, stand }) => {
  const length = async () =>
    ((await (await fetch(`${stand.url}/access/policy`)).json()) as { pwdMinLength: number }).pwdMinLength;
  await openApp("#opt=sec");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("8");
  await field.fill("12");
  await field.press("Enter");
  await expect.poll(length).toBe(12);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(length).toBe(8);
  await expect(field).toHaveValue("8");
});

test("опция домена пишется во все показанные домены; разные значения — строкой на домен", async ({
  page,
  openApp,
  stand,
}) => {
  const days = async () =>
    ((await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: Domain[] }).items.map(
      (d) => d.properties.keep?.eventsDays,
    );
  await openApp("#opt=keep");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("90");
  const before = await days();
  await field.fill("60");
  await field.press("Enter");
  await expect.poll(async () => (await days()).filter((d) => d === 60).length).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(days).toEqual(before);

  await page.locator("#aside").getByText("Время").click();
  await expect(page.getByText("разные значения")).toBeVisible();
  await page.getByRole("button", { name: "Всем доменам как в «Домен 1»" }).click();
  await expect(page.getByText("разные значения")).toBeHidden();
});

/** Сервер отвечает медленно: домены меняются по одному, события о них приходят между ответами. */
async function slowServer(page: Page, ms: number) {
  const seen = { patched: 0 };
  await page.route(/\/units\/[^/]+$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, ms));
    seen.patched += 1;
    return route.fulfill({ response });
  });
  return seen;
}
/** Сколько полей было на странице у строки за всё время: `window.seen`. */
const watchFields = (label: string) => `{
  const count = () => {
    const row = [...document.querySelectorAll(".op-row")].find((r) => r.textContent.includes("${label}"));
    return row ? row.querySelectorAll("input[type=number]").length : null;
  };
  window.seen = [count()];
  new MutationObserver(() => {
    const now = count();
    if (now !== null && now !== window.seen.at(-1)) window.seen.push(now);
  }).observe(document.body, { subtree: true, childList: true });
}`;

test("опция трёх доменов меняется на экране один раз", async ({ page, openApp }) => {
  await openApp("#opt=keep");
  const field = page.locator(".op-row").filter({ hasText: "Хранить события" }).locator("input[type=number]");
  await expect(field).toHaveValue("90");
  const server = await slowServer(page, 700);
  await page.evaluate(watchFields("Хранить события"));
  await field.fill("60");
  await field.press("Enter");
  // Ушли и вернулись посреди записи: строка та же
  await expect.poll(() => server.patched, { intervals: [20] }).toBeGreaterThan(0);
  await page.locator("#aside").getByText("Время", { exact: true }).click();
  await page.locator("#aside").getByText("Хранение данных", { exact: true }).click();
  await expect(field).toHaveValue("90");
  await expect(page.getByText(/^Хранить события: 60/)).toBeVisible();
  expect(server.patched, "запись — в несколько доменов").toBeGreaterThan(1);
  await expect(field).toHaveValue("60");
  expect(await page.evaluate("window.seen"), "поля на каждый домен не появлялись").toEqual([1]);
});

test("вторая правка, пока идёт первая, не теряется", async ({ page, openApp, stand }) => {
  const domains = async () =>
    ((await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: Domain[] }).items.filter(
      (d) => d.status?.link !== "offline",
    );
  await openApp("#opt=keep");
  await slowServer(page, 250);
  const field = page.locator(".op-row").filter({ hasText: "Хранить события" }).locator("input[type=number]");
  const put = async (days: string) => {
    await field.fill(days);
    await field.press("Enter");
  };
  const done = (days: string) => page.locator(".ttu").filter({ hasText: `Хранить события: ${days}` });
  const days = async () => [...new Set((await domains()).map((d) => d.properties.keep?.eventsDays))];
  // Вернули прежнее число, пока новое ещё пишется
  await put("60");
  await put("90");
  await expect(done("90")).toBeVisible();
  expect(await days()).toEqual([90]);
  // «Отменить» у второй правки возвращает первую, а не то, что было до обеих
  await put("50");
  await put("45");
  await done("45").getByRole("button", { name: "Отменить" }).click();
  await expect.poll(days).toEqual([50]);

  await page.locator("#aside").getByText("Обработка тревог", { exact: true }).click();
  const events = page.locator(".op-row").filter({ hasText: "События, которые поднимают тревогу" }).locator(".pf-chip");
  const free = events.and(page.locator("[aria-pressed=false]"));
  const [first, second] = [await free.nth(0).innerText(), await free.nth(1).innerText()];
  await events.filter({ hasText: first }).click();
  await events.filter({ hasText: second }).click();
  await expect(events.filter({ hasText: first })).toHaveAttribute("aria-pressed", "true");
  await expect(events.filter({ hasText: second })).toHaveAttribute("aria-pressed", "true");
  expect(new Set((await domains()).map((d) => d.properties.alarm?.domainEvents?.length))).toEqual(new Set([2]));
});

test("у первого домена значения нет: «Всем доменам как в…» снимает его у остальных, «Отменить» возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  const read = async () =>
    ((await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: (Domain & { version: string })[] })
      .items;
  const servers = async () =>
    (await read()).filter((d) => d.status?.link !== "offline").map((d) => d.properties.ntp?.server ?? null);
  // openApp начинает с чистого набора, поэтому значение снимаем после него
  await openApp("#opt=ntp");
  const first = (await read()).find((d) => d.name === "Домен 1");
  if (!first) throw new Error("В наборе нет «Домена 1»");
  const answer = await fetch(`${stand.url}/units/${first.uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${first.version}"` },
    body: JSON.stringify({ properties: { ntp: { server: null } } }),
  });
  expect(answer.status).toBe(200);
  const before = await servers();
  expect(before).toContain(null);
  expect(before.filter(Boolean).length, "у других доменов значение есть").toBeGreaterThan(1);

  const row = page.locator(".op-row").filter({ hasText: "Сервер времени" });
  await row.getByRole("button", { name: `Всем доменам как в «${first.name}»` }).click();
  await expect.poll(servers).toEqual(before.map(() => null));
  await expect(row).not.toContainText("разные значения");
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(servers).toEqual(before);
  await expect(row).toContainText("разные значения");
});

test("длина пароля: окно пароля показывает новую сразу, и когда её сменил другой человек", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("8");
  await field.fill("12");
  await field.press("Enter");
  await expect(page.getByText(/^Длина пароля, не меньше: 12/)).toBeVisible();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  const tree = page.getByRole("tree", { name: "Права" });
  await tree.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("не короче 12 знаков");

  const policy = (await (await fetch(`${stand.url}/access/policy`)).json()) as { version: string };
  const answer = await fetch(`${stand.url}/access/policy`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${policy.version}"` },
    body: JSON.stringify({ pwdMinLength: 10 }),
  });
  expect(answer.status).toBe(200);
  await expect(dialog).toContainText("не короче 10 знаков");
});

test("опция находится в общем поиске", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("combobox", { name: "Поиск" }).fill("Сервер времени");
  await page.getByRole("option", { name: "Сервер времени Время Настройка" }).first().click();
  await expect(page.getByRole("heading", { name: "Время" })).toBeVisible();
});

test("шаблон PDF: место блока мышью и числом, «Применить»", async ({ page, openApp, stand }) => {
  await openApp("#opt=export");
  const box = page.locator(".xp-sheet .xp-time");
  const at = await box.boundingBox();
  if (!at) throw new Error("нет блока «Дата и время»");
  await page.mouse.move(at.x + 20, at.y + 10);
  await page.mouse.down();
  await page.mouse.move(at.x + 80, at.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  const top = page.getByLabel("Сверху, %");
  await top.fill("88");
  await top.press("Enter");
  await page.getByLabel("Ориентация").selectOption({ label: "Альбомная" });
  await expect(page.getByText("Не применено: 2 изменения")).toBeVisible();
  await page.getByRole("button", { name: "Применить" }).click();
  await expect(page.getByText("Не применено")).toBeHidden();
  const { items } = (await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: Domain[] };
  const saved = items.find((d) => d.name === "Домен 1")?.properties.export;
  expect(saved?.orientation).toBe("landscape");
  expect(saved?.blocks).toMatchObject({ time: { top: 88 } });
});

/** Спросит ли браузер, если закрыть вкладку сейчас. */
const asksToLeave = async (page: Page) =>
  (await page.evaluate("dispatchEvent(new Event('beforeunload', { cancelable: true }))")) === false;
test("шаблон PDF: закрыть вкладку с правками или с новым файлом — браузер спрашивает", async ({ page, openApp }) => {
  await openApp("#opt=export");
  const pending = page.getByText("Не применено");
  const orientation = page.getByLabel("Ориентация");
  await expect(orientation).toBeVisible();
  expect(await asksToLeave(page)).toBe(false);
  await orientation.selectOption({ label: "Альбомная" });
  await expect(pending).toBeVisible();
  expect(await asksToLeave(page)).toBe(true);
  // Вернул прежнее значение — терять нечего
  await orientation.selectOption({ label: "Книжная" });
  await expect(pending).toBeHidden();
  expect(await asksToLeave(page)).toBe(false);

  const background = page.locator(".xp-file").filter({ has: page.getByText("Фон страницы", { exact: true }) });
  await background.locator("input[type=file]").setInputFiles({
    name: "fon.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(pending).toBeVisible();
  // Правки ждут и в другом разделе
  await page.locator("#tree").getByRole("button", { name: "Время" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Время");
  expect(await asksToLeave(page)).toBe(true);
  await page.locator("#tree").getByRole("button", { name: "Шаблон экспорта" }).click();
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(pending).toBeHidden();
  expect(await asksToLeave(page)).toBe(false);
});

test.describe("лицензии", () => {
  const keys = async (url: string) => ((await (await fetch(`${url}/licenses/keys`)).json()) as { items: Key[] }).items;
  const shared = "AX-PRO-2026-0001";

  test("кто занимает; снять домен с ключа и вернуть", async ({ page, openApp, stand }) => {
    await openApp("#opt=lic");
    const card = page.getByRole("group", { name: `Ключ ${shared}` });
    await card.getByRole("button", { name: "Кто занимает: 2" }).click();
    await expect(card.locator(".lic-ownc")).toHaveText(["Маскирование людей 1", "Маскирование людей 2"]);

    const before = await keys(stand.url);
    await card.getByRole("button", { name: "Снять с ключа: Домен 2" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("эти устройства перестанут работать");
    await ask.getByRole("textbox").fill("1");
    await ask.getByRole("button", { name: "Снять с ключа" }).click();
    await expect(page.getByRole("group", { name: "Без ключа" })).toContainText("Домен 2");
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(page.getByRole("group", { name: "Без ключа" })).toBeHidden();
    const limits = (list: Key[]) =>
      list.map((k) => [k.domainIds, k.features.map((f) => f.domains.map((d) => d.limit))]);
    expect(limits(await keys(stand.url))).toEqual(limits(before));
  });

  test("мастер: лимит домена", async ({ page, openApp, stand }) => {
    await openApp("#opt=lic");
    await page
      .getByRole("group", { name: `Ключ ${shared}` })
      .getByRole("button", { name: "Домены и лимиты…" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Далее" }).click();
    const limit = dialog.getByLabel("Домен 2, Камеры: лимит");
    await limit.fill("");
    await expect(dialog.getByRole("button", { name: "Далее" })).toBeDisabled();
    await limit.fill("10");
    await expect(dialog).toContainText("занято 12, лимит 10 — 2 камеры останутся без лицензии");
    await dialog.getByRole("button", { name: "Далее" }).click();
    await dialog.getByRole("button", { name: "Сохранить" }).click();
    await expect(dialog).toBeHidden();
    const cameras = (await keys(stand.url))[0]?.features.find((f) => f.code === "cameras");
    expect(cameras?.domains.map((d) => d.limit)).toEqual([null, 10]);
  });

  test("мастер: занятый серийный номер — отказ; удалить ключ и вернуть", async ({ page, openApp, stand }) => {
    await openApp("#opt=lic");
    await page.getByRole("button", { name: "Добавить ключ…" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Серийный номер", { exact: true }).click();
    await dialog.getByLabel("Серийный номер", { exact: true }).last().fill("FREE-2026-0003");
    await dialog.getByRole("button", { name: "Активировать ключ" }).click();
    await expect(dialog.getByRole("alert")).toContainText("уже есть в списке ключей");
    // Закрыли — черновик ждёт внизу, и после перезагрузки тоже
    await dialog.getByRole("button", { name: /^Закрыть/ }).click();
    await page.reload();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(dialog.getByLabel("Серийный номер", { exact: true }).last()).toHaveValue("FREE-2026-0003");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await page.getByRole("button", { name: "Не добавлять" }).click();
    await expect(dialog).toHaveCount(0);

    const card = page.getByRole("group", { name: "Ключ FREE-2026-0003" });
    await card.getByRole("button", { name: "Удалить ключ…" }).click();
    await dialog.getByRole("textbox").fill("1");
    await dialog.getByRole("button", { name: "Удалить ключ", exact: true }).click();
    await expect(card).toBeHidden();
    expect((await keys(stand.url)).map((k) => k.serial)).not.toContain("FREE-2026-0003");
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(card).toBeVisible();
  });
});

test("опция рабочего места: запись в журнал об изменении и об отмене", async ({ page, openApp, stand }) => {
  interface Entry {
    text: string;
    actor: string;
    fields: { change?: { field: string; before: string; after: string } };
  }
  const entries = async () =>
    ((await (await fetch(`${stand.url}/journal?kind=client.set&limit=10`)).json()) as { items: Entry[] }).items;
  await openApp("#opt=region");
  const date = page.getByLabel("Формат даты");
  const before = await date.locator("option:checked").innerText();
  await date.selectOption("ymd");
  const after = await date.locator("option:checked").innerText();
  await expect.poll(async () => (await entries()).length).toBe(1);
  expect((await entries())[0]?.fields.change).toEqual({ field: "Формат даты", before, after });
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(async () => (await entries()).length).toBe(2);
  expect((await entries())[0]?.fields.change).toEqual({ field: "Формат даты", before: after, after: before });
});

test("язык из меню пользователя и из «Опций», тема из шапки: запись в журнал о каждой смене", async ({
  page,
  openApp,
  stand,
}) => {
  const changes = async () => {
    const res = await fetch(`${stand.url}/journal?kind=client.set&limit=10`);
    const { items } = (await res.json()) as { items: { fields: { change?: { before: string; after: string } } }[] };
    return items.map(({ fields: { change } }) => `${change?.before ?? ""} → ${change?.after ?? ""}`);
  };
  await openApp("#opt=region");
  await page.locator("#ubtn").click();
  await page.locator(".upop select").selectOption("en");
  await expect.poll(changes).toEqual(["Русский → English"]);
  await page.keyboard.press("Escape");
  await page.getByLabel("Interface language").selectOption("ru");
  await expect.poll(changes).toEqual(["English → Русский", "Русский → English"]);
  await page.getByRole("button", { name: "Сменить тему" }).click();
  await expect.poll(async () => (await changes())[0]).toBe("Тёмная → Светлая");
});

test("опция рабочего места: система без записи о настройках клиента — запроса нет, опция меняется", async ({
  page,
  openApp,
}) => {
  const sent: string[] = [];
  page.on("request", (r) => r.url().includes("/journal/client-settings") && sent.push(r.method()));
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const all = (await res.json()) as { capabilities: { operations: string[] } };
    const operations = all.capabilities.operations.filter((o) => o !== "recordClientSettings");
    await route.fulfill({ response: res, json: { ...all, capabilities: { ...all.capabilities, operations } } });
  });
  await openApp("#opt=region");
  const date = page.getByLabel("Формат даты");
  await date.selectOption("ymd");
  await expect(page.getByRole("button", { name: "Отменить" })).toBeVisible();
  await expect(date).toHaveValue("ymd");
  expect(sent).toEqual([]);
});
