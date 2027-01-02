import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const rows = ".pj-r";
const DETAILS = "Подробности события";

/** Кнопка фильтра над списком: «Категория», «Пользователь: guard3». */
const filter = (page: Page, name: RegExp) => page.locator(".jr-line").getByRole("button", { name });
/** Запросы списка: параметры последнего. */
function watchList(page: Page) {
  const sent: URLSearchParams[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (/\/journal$/.test(url.pathname) && r.method() === "GET" && url.searchParams.get("limit") !== "1")
      sent.push(url.searchParams);
  });
  return (name: string) => sent.at(-1)?.get(name) ?? null;
}
/** Система без части возможностей. */
async function without(page: Page, list: "operations" | "features", ...names: string[]) {
  await page.route("**/reference", async (route) => {
    const answer = await route.fetch();
    const reference = (await answer.json()) as { capabilities: Record<typeof list, string[]> };
    reference.capabilities[list] = reference.capabilities[list].filter((o) => !names.includes(o));
    await route.fulfill({ response: answer, json: reference });
  });
}
interface Shown {
  items: { deviceId?: string; cameraId?: string; fields?: { node?: { id: string; name: string } } }[];
}

test("условия: кнопка фильтра, «=» и «≠» в подробностях, сброс", async ({ page, openApp }) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  const before = await page.locator(rows).count();
  await filter(page, /^Категория/).click();
  await page.getByRole("group", { name: "Категория" }).getByText("Информация").click();
  await expect.poll(() => page.locator(rows).count()).toBeLessThan(before);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Сбросить всё" }).click();
  await expect(page.locator(rows)).toHaveCount(before);

  // Щелчок по любому месту строки открывает событие, а список не меняет
  await page.locator(rows).filter({ hasText: "guard3" }).first().getByText("guard3").first().click();
  const panel = page.getByRole("complementary", { name: DETAILS });
  await expect(panel).toBeVisible();
  await expect(page.locator(rows)).toHaveCount(before);
  const who = panel.getByRole("definition").filter({ hasText: "guard3" });
  await who.getByRole("button", { name: "Показать только такие события" }).click();
  await expect(filter(page, /^Пользователь: guard3/)).toBeVisible();
  await expect(page.locator(rows).filter({ hasNotText: "guard3" })).toHaveCount(0);
  await who.getByRole("button", { name: "Скрыть такие события" }).click();
  await expect(filter(page, /^Пользователь: кроме guard3/)).toBeVisible();
  await expect(page.locator(rows).filter({ hasText: "система" }).first()).toBeVisible();
  await panel.getByRole("button", { name: "Закрыть подробности" }).click();
  await expect(panel).toHaveCount(0);
});

test("свой период: «с» и «по» уходят в запрос; «по» раньше «с» — ошибка", async ({ page, openApp }) => {
  const last = watchList(page);
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  await page.getByRole("button", { name: "Период" }).click();
  const own = page.getByRole("group", { name: "Свой период" });
  const to = await own.getByLabel("По").inputValue();
  await own.getByLabel("По").fill("2020-01-01T00:00");
  await expect(own.getByRole("alert")).toHaveText("Время «По» раньше времени «С». Изменить одно из них.");
  await expect(own.getByRole("button", { name: "Показать" })).toBeDisabled();
  await own.getByLabel("По").fill(to);
  await expect(own.getByRole("alert")).toHaveCount(0);
  await own.getByRole("button", { name: "Показать" }).click();
  await expect.poll(() => last("to")).not.toBeNull();
  expect(Date.parse(last("from") ?? "")).toBeLessThan(Date.parse(last("to") ?? ""));
  await expect(page.locator(rows).first()).toBeVisible();
});

test("«Сервер»: один сервер или один домен — свой параметр запроса, вместе с другими условиями", async ({
  page,
  openApp,
}) => {
  const last = watchList(page);
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  const answer = page.waitForResponse((r) => r.url().includes("serverId="));
  await filter(page, /^Сервер/).click();
  const list = page.getByRole("radiogroup", { name: "Сервер" });
  await list.getByRole("textbox").fill("Офис");
  await list.getByText("Центр/Сервер — Офис").click();
  const { items } = (await (await answer).json()) as Shown;
  expect(items.length).toBeGreaterThan(0);
  expect(items.filter((e) => e.fields?.node && !e.fields.node.name.includes("Офис"))).toEqual([]);
  await expect(filter(page, /^Сервер: Центр\/Сервер — Офис/)).toBeVisible();
  expect(last("serverId")).toBe("20000001-0000-4000-8000-000000000000");
  expect(last("deviceId")).toBeNull();

  await list.getByRole("textbox").fill("Домен 2");
  await list.getByText("Домен 2").click();
  await expect.poll(() => last("domainId")).toBe("10000002-0000-4000-8000-000000000000");
  expect(last("serverId")).toBeNull();
  await page.keyboard.press("Escape");
  await filter(page, /^Категория/).click();
  await page.getByRole("group", { name: "Категория" }).getByText("Информация").click();
  await expect.poll(() => last("level")).not.toBeNull();
  expect(last("domainId")).toBe("10000002-0000-4000-8000-000000000000");
  await page.keyboard.press("Escape");
  // Backspace в пустом поле убирает и это условие
  const field = page.getByRole("combobox", { name: "Поиск в журнале" });
  await field.press("Backspace");
  await expect.poll(() => last("domainId")).toBeNull();
  await expect(filter(page, /^Сервер$/)).toBeVisible();
});

test("система без отбора по серверу: кнопки «Сервер» нет", async ({ page, openApp }) => {
  await without(page, "features", "journalByServer");
  await openApp("#log");
  await expect(filter(page, /^Пользователь/)).toBeVisible();
  await expect(filter(page, /^Сервер/)).toHaveCount(0);
});

test("система без поиска по журналу: категория, период, фильтров нет", async ({ page, openApp }) => {
  const last = watchList(page);
  await without(page, "features", "journalSearch");
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  await expect(filter(page, /^Пользователь/)).toHaveCount(0);
  await page.getByRole("button", { name: "Категория событий" }).click();
  await page.getByRole("button", { name: "Тревоги" }).click();
  await expect.poll(() => last("category")).toBe("alarm");
  await expect(page.getByRole("button", { name: "Категория событий" })).toHaveText("Тревоги");
  await page.getByRole("button", { name: "Период" }).click();
  await page.getByRole("group", { name: "Свой период" }).getByRole("button", { name: "Показать" }).click();
  await expect.poll(() => last("to")).not.toBeNull();
});

test("система без счётчиков: виды событий — без чисел, объекты подсказывает поиск", async ({ page, openApp }) => {
  await without(page, "operations", "listJournalFacets");
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  await filter(page, /^Категория/).click();
  const group = page.getByRole("group", { name: "Категория" });
  await expect(group.getByText("Информация")).toBeVisible();
  await expect(group).not.toContainText(/\d/);
  await page.keyboard.press("Escape");
  await filter(page, /^Объект/).click();
  await expect(page.getByText("Найти значение в строке поиска.")).toBeVisible();
  await page.keyboard.press("Escape");
  // Сколько событий, консоль не знает: нуля в окне нет
  await page.getByRole("button", { name: "Экспорт…" }).click();
  const window = page.getByRole("dialog", { name: "Экспорт журнала" });
  await expect(window.getByText("Период", { exact: true })).toBeVisible();
  await expect(window.getByText("События", { exact: true })).toHaveCount(0);
});

test("ширина подробностей: мышь, стрелки, двойной щелчок; браузер её помнит", async ({ page, openApp }) => {
  await page.setViewportSize({ width: 1366, height: 680 });
  await openApp("#log");
  await page.locator(rows).first().click();
  const panel = page.getByRole("complementary", { name: DETAILS });
  const width = async () => Math.round((await panel.boundingBox())?.width ?? 0);
  const grip = page.getByRole("separator", { name: "Ширина подробностей" });
  expect(await width()).toBe(340);
  const box = await grip.boundingBox();
  if (!box) throw new Error("границы нет");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 100, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(width).toBe(440);
  await grip.press("ArrowRight");
  await expect.poll(width).toBe(420);
  await page.reload();
  await page.locator(rows).first().click();
  await expect.poll(width).toBe(420);
  // Списку остаётся 480 px, «Рядом» и крестик — на своих местах
  await page.mouse.move(x - 80, y);
  await page.mouse.down();
  await page.mouse.move(150, y, { steps: 5 });
  await page.mouse.up();
  const list = await page.locator(".pj-main").boundingBox();
  expect(Math.round(list?.width ?? 0)).toBe(480);
  const [facts, near, head, close] = await Promise.all(
    [
      panel.locator(".pj-kv"),
      panel.locator(".pj-near"),
      panel.locator(".pj-det-hd"),
      panel.getByRole("button", { name: "Закрыть подробности" }),
    ].map((l) => l.boundingBox()),
  );
  if (!facts || !near || !head || !close) throw new Error("в подробностях нет блока");
  expect(near.y).toBeGreaterThan(facts.y + facts.height);
  expect(head.x + head.width - close.x - close.width).toBeLessThan(24);
  await grip.dblclick();
  await expect.poll(width).toBe(340);
});

test("ширина подробностей: отпустили раньше, чем браузер нарисовал последний шаг мыши", async ({ page, openApp }) => {
  await page.setViewportSize({ width: 1366, height: 680 });
  await openApp("#log");
  await page.locator(rows).first().click();
  const panel = page.getByRole("complementary", { name: DETAILS });
  const width = async () => Math.round((await panel.boundingBox())?.width ?? 0);
  const grip = page.getByRole("separator", { name: "Ширина подробностей" });
  const box = await grip.boundingBox();
  if (!box) throw new Error("границы нет");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 20, y);
  await expect.poll(width).toBe(360);
  // Шаг и отпускание приходят подряд: так бывает в WebKit на занятом компьютере
  await grip.evaluate((el, clientX) => {
    const { PointerEvent } = globalThis as unknown as { PointerEvent: new (type: string, init: object) => unknown };
    const target = el as unknown as { dispatchEvent: (e: unknown) => void };
    for (const type of ["pointermove", "pointerup"])
      target.dispatchEvent(new PointerEvent(type, { clientX, buttons: 1, bubbles: true }));
  }, x - 100);
  await expect.poll(width).toBe(440);
  await page.mouse.up();
  await page.reload();
  await page.locator(rows).first().click();
  await expect.poll(width).toBe(440);
});

test("остановить чтение: запрос обрывается, записей прежнего отбора нет, «Прочитать снова»", async ({
  page,
  openApp,
}) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  let slow = true;
  await page.route(/\/journal(\/facets)?\?/, async (route) => {
    // Страница обрывает запрос: ответа он не ждёт
    if (slow) await new Promise((ok) => setTimeout(ok, 8000));
    await route.continue().catch(() => undefined);
  });
  const aborted = page.waitForEvent("requestfailed", (r) => /\/journal\?/.test(r.url()));
  await filter(page, /^Категория/).click();
  await page.getByRole("group", { name: "Категория" }).getByText("Информация").click();
  await page.keyboard.press("Escape");
  const stop = page.getByRole("button", { name: "Остановить чтение" });
  await expect(stop).toBeVisible();
  await stop.click();
  await aborted;
  await expect(page.getByText("Чтение журнала остановлено.")).toBeVisible();
  await expect(page.locator(rows)).toHaveCount(0);
  slow = false;
  await page.getByRole("button", { name: "Прочитать снова" }).click();
  await expect(page.locator(rows).first()).toBeVisible();
  await expect(page.getByText("Чтение журнала остановлено.")).toHaveCount(0);
});

test("новое событие объекта, которого на экране нет, появляется само", async ({ page, openApp, stand }) => {
  await openApp("#log");
  await page.getByRole("button", { name: "Период" }).click();
  await page.getByRole("button", { name: "За 1 час" }).click();
  await expect(page.locator(rows).first()).toBeVisible();
  const read = async (path: string) => (await fetch(`${stand.url}${path}`)).json();
  const { items } = (await read("/journal?limit=1000")) as Shown;
  const known = new Set(items.flatMap((e) => [e.deviceId, e.cameraId]));
  const cameras = (await read("/units?kind=camera&limit=200")) as { items: { uid: string }[] };
  const camera = cameras.items.find((c) => !known.has(c.uid))?.uid;
  const at = new Date().toISOString();
  const event = { at, occurredAt: at, text: "Проба: камеры на экране нет", kind: "io.input", level: "info" };
  const sent = await fetch(`${stand.url}/test/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "journal.event", deviceId: camera, event: { ...event, source: "cam" } }),
  });
  expect(sent.status).toBe(200);
  await expect(page.locator(rows).filter({ hasText: "Проба: камеры на экране нет" })).toBeVisible({ timeout: 20_000 });
});

test("подробности: сервер действия и сервер камеры — разные строки", async ({ page, openApp }) => {
  await page.route(/\/journal\?/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Shown;
    const node = { id: "20000009-0000-4000-8000-000000000000", name: "Сервер — Логистика" };
    const items = body.items.map((e) => ({ ...e, fields: { ...e.fields, node } }));
    await route.fulfill({ response, json: { ...body, items } });
  });
  await openApp("#log");
  await page.locator(rows).filter({ hasText: "Камера NVR 7" }).first().click();
  const facts = page.getByRole("complementary", { name: DETAILS }).locator(".pj-kv");
  await expect(facts.locator("dt", { hasText: /^Сервер$/ }).locator("+ dd")).toHaveText("Сервер — Логистика");
  await expect(facts.locator("dt", { hasText: "Сервер камеры" }).locator("+ dd")).not.toHaveText(/Логистика|^$/);
});

test("одно действие — одна строка: запись о запросе рядом с записью об объекте не стоит", async ({
  page,
  openApp,
  stand,
}) => {
  const last = watchList(page);
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  expect(last("hideDetailedRequests")).toBe("true");
  const { items } = (await (await fetch(`${stand.url}/units?kind=camera&limit=1`)).json()) as {
    items: { uid: string; version: string }[];
  };
  const unit = items[0];
  await fetch(`${stand.url}/units/${unit?.uid ?? ""}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${unit?.version ?? ""}"` },
    body: JSON.stringify({ name: "Камера с новым именем" }),
  });
  await page.reload();
  const added = page.locator(rows).filter({ hasText: "Камера с новым именем" }).filter({ hasText: "Изменение камеры" });
  await expect(added).toHaveCount(1);
  await expect(page.locator(rows).filter({ hasText: "PATCH" })).toHaveCount(0);
});

test("поиск в шапке: подсказка, текст, Backspace", async ({ page, openApp }) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  await page.keyboard.press("Control+k");
  const field = page.getByRole("combobox", { name: "Поиск в журнале" });
  await expect(field).toBeFocused();
  await field.fill("-guard3");
  await expect(page.getByText("Скрыть: пользователь")).toBeVisible();
  await field.press("Enter");
  await expect(filter(page, /^Пользователь: кроме guard3/)).toBeVisible();
  await field.press("Backspace");
  await expect(filter(page, /^Пользователь$/)).toBeVisible();
  await field.fill("линию");
  await field.press("Enter");
  await expect(page.getByRole("group", { name: "Условия поиска" })).toContainText("«линию»");
  await expect(page.locator(rows).filter({ hasNotText: "линию" })).toHaveCount(0);
  await expect(page.locator(`${rows} mark`).first()).toHaveText("линию");
});

test("событие: панель, рядом, видео", async ({ page, openApp }) => {
  await openApp("#log");
  const row = page.locator(rows).filter({ hasText: "Камера NVR 7" }).first();
  await row.click();
  const panel = page.getByRole("complementary", { name: "Подробности события" });
  await expect(panel).toContainText("Случилось:");
  await expect(panel.locator(".pj-nr").first()).toBeVisible();
  await panel.getByRole("button", { name: /Открыть видео/ }).click();
  await expect(page.locator("#tree").getByRole("treeitem").first()).toBeVisible();
  await expect(page.locator("main")).toContainText("Камера NVR 7");
});

test("сохранить поиск; он — в подсказках строки поиска", async ({ page, openApp }) => {
  await openApp("#log");
  const field = page.getByRole("combobox", { name: "Поиск в журнале" });
  await filter(page, /^Категория/).click();
  const row = page.getByRole("group", { name: "Категория" }).locator(".pjb-r", { hasText: "Ошибка" });
  await row.hover();
  await row.getByText("только").click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Сохранить поиск" }).click();
  await page.getByRole("button", { name: "Сбросить всё" }).click();
  await field.click();
  await page.getByRole("option", { name: "Ошибка · 24 часа" }).first().click();
  await expect(filter(page, /^Категория: Ошибка/)).toBeVisible();
});

test("экспорт: CSV; TXT со своим именем; плохое имя не проходит", async ({ page, openApp }) => {
  await openApp("#log");
  const open = page.getByRole("button", { name: "Экспорт…" });
  const save = page.getByRole("button", { name: "Сохранить файл" });
  await open.click();
  const window = page.getByRole("dialog", { name: "Экспорт журнала" });
  await expect(window).toContainText("В файле будут логины и IP-адреса.");
  const table = page.waitForEvent("download");
  await save.click();
  expect((await table).suggestedFilename()).toMatch(/\.csv$/);
  await expect(window).toHaveCount(0);

  await open.click();
  await window.getByRole("radio", { name: /TXT/ }).check();
  const name = window.getByLabel("Имя файла");
  await name.fill("аудит:22");
  await expect(window.getByRole("alert")).toContainText("Убрать из имени знаки");
  await expect(save).toBeDisabled();
  await name.fill("аудит");
  const file = page.waitForEvent("download");
  await save.click();
  const text = await file;
  expect(text.suggestedFilename()).toBe("аудит.txt");
  const lines = (await readFile(await text.path(), "utf8")).split("\r\n");
  expect(lines[0]?.split("\t").slice(1, 4)).toEqual(["Случилось", "Записано", "Группа"]);
  expect(new Set(lines.map((l) => l.split("\t").length))).toEqual(new Set([12]));
});

test("экспорт в несколько файлов: в каждом заголовок, событий вместе столько же", async ({ page, openApp }) => {
  await openApp("#log");
  await page.getByRole("button", { name: "Период" }).click();
  await page.getByRole("button", { name: "За 30 дней" }).click();
  await expect
    .poll(async () =>
      Number(/из\s+([\d\s]+)/.exec(await page.locator(".pj-pg-n").innerText())?.[1]?.replace(/\D/g, "")),
    )
    .toBeGreaterThan(1000);
  const total = Number(/из\s+([\d\s]+)/.exec(await page.locator(".pj-pg-n").innerText())?.[1]?.replace(/\D/g, ""));
  await page.getByRole("button", { name: "Экспорт…" }).click();
  const window = page.getByRole("dialog", { name: "Экспорт журнала" });
  await window.getByLabel("Имя файла").fill("части");
  await window.getByLabel("Разделить на файлы").selectOption("1000");
  const count = Math.ceil(total / 1000);
  await expect(window).toContainText(new RegExp(`Консоль сохранит ${count} файл`));
  const files: { name: string; path: Promise<string> }[] = [];
  page.on("download", (d) => files.push({ name: d.suggestedFilename(), path: d.path() }));
  await window.getByRole("button", { name: "Сохранить файлы" }).click();
  await expect.poll(() => files.length, { timeout: 15_000 }).toBe(count);
  await expect(page.getByText(`первый — части-1.csv, последний — части-${count}.csv`)).toBeVisible();
  expect(files.map((f) => f.name).sort()).toEqual(Array.from({ length: count }, (_, i) => `части-${i + 1}.csv`).sort());
  let events = 0;
  for (const { path } of files) {
    const lines = (await readFile(await path, "utf8")).split("\r\n").filter(Boolean);
    expect(lines[0]).toContain("ID;Случилось;Записано");
    events += lines.length - 1;
  }
  expect(events).toBe(total);
});

test("свой период: год ещё пишут — консоль на месте, «Показать» ждёт всю дату", async ({ page, openApp }) => {
  const last = watchList(page);
  await openApp("#log");
  await page.getByRole("button", { name: "Период" }).click();
  const own = page.getByRole("group", { name: "Свой период" });
  const show = own.getByRole("button", { name: "Показать" });
  for (const year of ["0002", "0020", "0202"]) {
    await own.getByLabel("С", { exact: true }).fill(`${year}-12-01T09:00`);
    await expect(show).toBeDisabled();
  }
  await own.getByLabel("С", { exact: true }).fill("2026-12-01T09:00");
  await show.click();
  await expect.poll(() => last("from")).toContain("2026-12-01T");
});

test("окно экспорта: событий меньше части — файл один; служебные названы", async ({ page, openApp }) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  const hidden = /Служебные скрыты: (\d+)/.exec(await page.locator(".pj-pg").innerText())?.[1] ?? "нет";
  await page.getByRole("button", { name: "Экспорт…" }).click();
  const window = page.getByRole("dialog", { name: "Экспорт журнала" });
  await expect(window).toContainText(`Служебные события в файл не попадут: ${hidden}`);
  await window.getByLabel("Разделить на файлы").selectOption("1000");
  await expect(window).toContainText(/Событий не больше 1\s000: консоль сохранит один файл\./);
});

test("экспорт: «Остановить» — файла нет, окно остаётся", async ({ page, openApp }) => {
  await openApp("#log");
  await page.route(/\/journal\/export\?/, async (route) => {
    await new Promise((ok) => setTimeout(ok, 6000));
    await route.continue().catch(() => undefined);
  });
  let saved = 0;
  page.on("download", () => saved++);
  await page.getByRole("button", { name: "Экспорт…" }).click();
  const window = page.getByRole("dialog", { name: "Экспорт журнала" });
  const aborted = page.waitForEvent("requestfailed", (r) => r.url().includes("/journal/export"));
  await window.getByRole("button", { name: "Сохранить файл" }).click();
  await expect(window.getByRole("button", { name: "Сервер готовит файл…" })).toBeVisible();
  await window.getByRole("button", { name: "Остановить" }).click();
  await aborted;
  await expect(page.getByText("Экспорт остановлен. Консоль не сохранила файл.")).toBeVisible();
  await expect(window.getByRole("button", { name: "Сохранить файл" })).toBeEnabled();
  expect(saved).toBe(0);
});

test("операции: отменить и повторить правку", async ({ page, openApp, stand }) => {
  await openApp("#log");
  const { items } = (await (await fetch(`${stand.url}/units?kind=folder&limit=1`)).json()) as {
    items: { uid: string; version: string }[];
  };
  const unit = items[0];
  await fetch(`${stand.url}/units/${unit?.uid ?? ""}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${unit?.version ?? ""}"` },
    body: JSON.stringify({ name: "Другая папка" }),
  });
  await page.getByRole("button", { name: "Операции" }).click();
  const row = page.getByRole("row", { name: /Другая папка/ });
  await row.getByRole("button", { name: "Отменить" }).click();
  await expect(page.getByText("Возвращено: 1")).toBeVisible();
  await page
    .getByRole("row", { name: /правка/ })
    .getByRole("button", { name: "Повторить" })
    .click();
  await expect(page.getByText("Повторено: 1")).toBeVisible();
});

test("система не собирает CSV: файл собирает консоль", async ({ page, openApp }) => {
  await without(page, "operations", "exportJournal");
  await openApp("#log");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Экспорт…" }).click();
  await page.getByRole("button", { name: "Сохранить файл" }).click();
  const text = await readFile(await (await download).path(), "utf8");
  expect(text.split("\r\n")[0]).toBe(
    "\ufeffID;Случилось;Записано;Группа;Код события;Событие;Объект;ID объекта;Кто;IP-адрес;Было → стало;Описание",
  );
  expect(text.split("\r\n")[1]).toMatch(/^[^;]+;\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d;/);
});

test("операции: шаг команды вида назван именем вида", async ({ page, openApp }) => {
  await page.route(/\/operations(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: object[] };
    const item = { index: 0, targetId: "archive.local", kind: "archive.local", state: "ok", code: null };
    const op = { id: "k", state: "done", single: true, ok: 1, failed: 0, total: 1, items: [item], revertOf: null };
    const at = { actor: "admin", redoOf: null, createdAt: "2026-12-08T10:00:00Z", finishedAt: "2026-12-08T10:00:01Z" };
    await route.fulfill({ response, json: { ...body, items: [{ ...op, ...at }, ...body.items] } });
  });
  const kinds = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/kinds"));
  await openApp("#log");
  const { items } = (await (await kinds).json()) as { items: { kind: string; label: { text: string } }[] };
  const label = items.find((k) => k.kind === "archive.local")?.label.text ?? "";
  await page.getByRole("button", { name: "Операции" }).click();
  await expect(page.locator("main tbody tr").first()).toContainText(label);
  await expect(page.locator("main tbody tr").first()).not.toContainText("удалён");
});

test("не все серверы ответили: плашка над журналом, тост выгрузки", async ({ page, openApp, stand }) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  const note = page.getByRole("status").filter({ hasText: "Не все серверы ответили" });
  await expect(note).toHaveCount(0);
  await fetch(`${stand.url}/test/partial`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unavailable: [{ what: "server", id: "20000002-0000-4000-8000-000000000000" }] }),
  });
  await page.reload();
  await expect(note).toBeVisible();
  await note.getByRole("button", { name: "Что не ответило" }).click();
  await expect(note).toContainText("Сервер «Сервер — Склад»");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Экспорт…" }).click();
  await page.getByRole("button", { name: "Сохранить файл" }).click();
  await download;
  await expect(page.getByText(/в файле могут быть не все события/)).toBeVisible();
});

// Запрос ngp 172800Z: отбор сменился, а журнал отвечает 503 — на месте списка «повторяет запрос», а не записи прежнего отбора;
// уведомление держится всё ожидание; без params.reason: starting — «сервер недоступен»
test("сервер не ответил при смене отбора: записей прежнего отбора нет, уведомление всё ожидание", async ({
  page,
  openApp,
}) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  let down = true;
  await page.route(/\/journal\?/, async (route) => {
    if (!down || route.request().method() !== "GET") return route.fallback();
    await route.fulfill({
      status: 503,
      headers: { "Retry-After": "1", "Content-Type": "application/problem+json" },
      body: JSON.stringify({ code: "UPSTREAM_UNAVAILABLE", message: "Сервер домена не ответил" }),
    });
  });
  await filter(page, /^Категория/).click();
  await page.getByRole("group", { name: "Категория" }).getByText("Информация").click();
  await expect(page.getByText("Сервер не ответил. Консоль повторяет запрос…")).toBeVisible();
  await expect(page.locator(rows)).toHaveCount(0);
  const toast = page.getByText("Сервер недоступен, повторяем через 1 с");
  await expect(toast).toBeVisible();
  // После третьего повтора уведомление всё ещё на экране
  await page.waitForTimeout(3500);
  await expect(toast).toBeVisible();
  await expect(page.getByText(/Бэкенд запускается/)).toHaveCount(0);
  down = false;
  await expect(page.locator(rows).first()).toBeVisible();
  await expect(toast).toHaveCount(0);
});

test("чтение не удалось: условия на месте, «Прочитать снова»", async ({ page, openApp }) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  let broken = true;
  await page.route(/\/journal\?/, async (route) => {
    if (!broken) return route.fallback();
    const body = JSON.stringify({ code: "INTERNAL", message: "Сбой" });
    await route.fulfill({ status: 500, headers: { "Content-Type": "application/problem+json" }, body });
  });
  await page.getByRole("button", { name: "Период" }).click();
  await page.getByRole("button", { name: "За 7 дней" }).click();
  const again = page.getByRole("button", { name: "Прочитать снова" });
  await expect(again).toBeVisible();
  await expect(page.getByRole("button", { name: "Период: За 7 дней" })).toBeVisible();
  await expect(filter(page, /^Категория/)).toBeVisible();
  broken = false;
  await again.click();
  await expect(page.locator(rows).first()).toBeVisible();
});

test("остановить чтение, пока сервер отвечает 503: повторов больше нет, уведомление ушло", async ({
  page,
  openApp,
}) => {
  let asked = 0;
  await page.route(/\/journal(\/facets)?\?/, async (route) => {
    asked++;
    await route.fulfill({
      status: 503,
      headers: { "Retry-After": "1", "Content-Type": "application/problem+json" },
      body: JSON.stringify({ code: "UPSTREAM_UNAVAILABLE", message: "Сервер домена не ответил" }),
    });
  });
  await openApp("#log");
  const toast = page.getByText("Сервер недоступен, повторяем через 1 с");
  await expect(toast).toBeVisible();
  await page.getByRole("button", { name: "Остановить чтение" }).click();
  await expect(page.getByText("Чтение журнала остановлено.")).toBeVisible();
  await expect(toast).toHaveCount(0);
  const before = asked;
  await page.waitForTimeout(2500);
  expect(asked).toBe(before);
});

test("остановить чтение другой страницы: на экране остаётся прежняя", async ({ page, openApp }) => {
  await openApp("#log");
  const first = page.locator(rows).first();
  await expect(first).toBeVisible();
  const pages = page.getByRole("navigation", { name: /./ }).filter({ hasText: "Записи" });
  await pages.getByRole("combobox").selectOption("50");
  await expect(pages).toContainText("1–50");
  const id = await first.getAttribute("id");
  await page.route(/\/journal\?.*cursor=/, async (route) => {
    await new Promise((ok) => setTimeout(ok, 8000));
    await route.continue().catch(() => undefined);
  });
  const aborted = page.waitForEvent("requestfailed", (r) => r.url().includes("cursor="));
  await pages.getByRole("button", { name: "Вперёд" }).click();
  await page.getByRole("button", { name: "Остановить чтение" }).click();
  await aborted;
  await expect(pages).toContainText("1–50");
  await expect(first).toHaveAttribute("id", id ?? "");
  await expect(page.getByText("Чтение журнала остановлено.")).toHaveCount(0);
});

test("долгое чтение: список читаем один раз, о новых записях не спрашиваем, пока его нет", async ({
  page,
  openApp,
}) => {
  const asked: string[] = [];
  await page.route(/\/journal\?/, async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("limit") ?? "");
    if (asked.at(-1) !== "1") await new Promise((ok) => setTimeout(ok, 2500));
    await route.fallback();
  });
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(asked).toEqual(["100"]);
});

test("сохранить поиск со своим периодом: даты — в имени, поиск их возвращает", async ({ page, openApp }) => {
  const last = watchList(page);
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  await page.getByRole("button", { name: "Период" }).click();
  await page.getByRole("group", { name: "Свой период" }).getByRole("button", { name: "Показать" }).click();
  await expect.poll(() => last("to")).not.toBeNull();
  const period = page.getByRole("button", { name: /^Период: / });
  const own = (await period.getAttribute("aria-label")) ?? "";
  expect(own).toContain("–");
  await page.getByRole("button", { name: "Сохранить поиск" }).click();
  await page.getByRole("button", { name: "Сбросить всё" }).click();
  await expect.poll(() => last("to")).toBeNull();
  await page.getByRole("combobox", { name: "Поиск в журнале" }).click();
  await page
    .getByRole("option", { name: /^\d\d\.\d\d\.\d{4}, \d\d:\d\d – \d\d\.\d\d\.\d{4}, \d\d:\d\d/ })
    .first()
    .click();
  await expect(period).toHaveAccessibleName(own);
});

test("подробности с клавиатуры: фокус остаётся на стрелке, крестик возвращает его к списку", async ({
  page,
  openApp,
}) => {
  await openApp("#log");
  await page.locator(rows).first().click();
  const panel = page.getByRole("complementary", { name: DETAILS });
  const older = panel.getByRole("button", { name: "Событие старше" });
  await older.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.locator(rows).nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(older).toBeFocused();
  await panel.getByRole("button", { name: "Закрыть подробности" }).press("Enter");
  await expect(page.getByRole("listbox", { name: "События" })).toBeFocused();
});

test("сохранённый поиск с сервером, а система по серверу не отбирает: параметра в запросе нет", async ({
  page,
  openApp,
}) => {
  const last = watchList(page);
  await openApp("#log");
  await filter(page, /^Сервер/).click();
  await page.getByRole("radiogroup", { name: "Сервер" }).getByText("Домен 2").click();
  await expect.poll(() => last("domainId")).not.toBeNull();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Сохранить поиск" }).click();
  await without(page, "features", "journalByServer");
  await page.reload();
  await expect(page.locator(rows).first()).toBeVisible();
  await page.getByRole("combobox", { name: "Поиск в журнале" }).click();
  await page
    .getByRole("option", { name: /Домен 2/ })
    .first()
    .click();
  await expect(page.locator(rows).first()).toBeVisible();
  expect(last("domainId")).toBeNull();
});

test("подробности: из события — к правилу и к пользователю", async ({ page, openApp, stand }) => {
  await openApp("#log");
  const panel = page.getByRole("complementary", { name: DETAILS });
  const { items } = (await (await fetch(`${stand.url}/journal?kind=rule.fire&limit=1`)).json()) as {
    items: { text: string; fields: { ruleId: string } }[];
  };
  // Запуск правила — служебное событие: сначала список его не показывает
  await page.locator(".pj-pg").getByRole("button", { name: "Показать" }).click();
  const rule = (await (await fetch(`${stand.url}/rules/${items[0]?.fields.ruleId ?? ""}`)).json()) as { name: string };
  await page
    .locator(rows)
    .filter({ hasText: items[0]?.text ?? "" })
    .first()
    .click();
  await panel.getByRole("button", { name: rule.name, exact: true }).click();
  await expect(page.getByRole("tab", { name: "Автоматизация" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(rule.name);

  await page.goBack();
  await page.locator(rows).filter({ hasText: "guard3" }).first().click();
  await panel.getByRole("button", { name: "guard3", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Права", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("guard3");
});

test("подробности: пользователя уже нет — консоль говорит об этом и остаётся на месте", async ({ page, openApp }) => {
  await page.route(/\/access\/users\?/, (route) => route.fulfill({ json: { items: [], total: 0 } }));
  await openApp("#log");
  await page.locator(rows).filter({ hasText: "guard3" }).first().click();
  await page.getByRole("complementary", { name: DETAILS }).getByRole("button", { name: "guard3", exact: true }).click();
  await expect(page.getByText("Пользователя guard3 нет в разделе «Права» этой консоли")).toBeVisible();
  await expect(page.getByRole("complementary", { name: DETAILS })).toBeVisible();
});
