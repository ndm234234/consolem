import { readFile } from "node:fs/promises";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const rows = ".pj-r";

test("условия: панель слева, чип, ячейка, сброс", async ({ page, openApp }) => {
  await openApp("#log");
  await expect(page.locator(rows).first()).toBeVisible();
  const before = await page.locator(rows).count();
  await page.getByRole("group", { name: "Категория" }).getByText("Информация").click();
  await expect.poll(() => page.locator(rows).count()).toBeLessThan(before);
  await page.getByRole("button", { name: "Сбросить всё" }).click();
  await expect(page.locator(rows)).toHaveCount(before);

  await page.locator(`${rows} .pj-cell`, { hasText: "guard3" }).first().click();
  const conditions = page.getByRole("group", { name: "Условия поиска" });
  await expect(conditions).toContainText("Пользователь = guard3");
  await expect(page.locator(rows).filter({ hasNotText: "guard3" })).toHaveCount(0);
  await conditions.getByRole("button", { name: /guard3/ }).click();
  await expect(conditions).toContainText("Пользователь ≠ guard3");
  await expect(page.locator(rows).filter({ hasText: "система" }).first()).toBeVisible();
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
  const conditions = page.getByRole("group", { name: "Условия поиска" });
  await expect(conditions).toContainText("≠ guard3");
  await field.press("Backspace");
  await expect(conditions).not.toContainText("guard3");
  await field.fill("линию");
  await field.press("Enter");
  await expect(conditions).toContainText("«линию»");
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

test("сохранить поиск; выгрузить CSV", async ({ page, openApp }) => {
  await openApp("#log");
  await page.getByRole("button", { name: "Ошибки за 24 часа" }).click();
  await page.getByRole("button", { name: "Сохранить поиск" }).click();
  await expect(page.locator("#tree").getByText("Ошибка · 24 часа")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Экспорт CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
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
  await page.locator("#tree").getByText("Операции").click();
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
  await page.route("**/reference", async (route) => {
    const answer = await route.fetch();
    const reference = (await answer.json()) as { capabilities: { operations: string[] } };
    reference.capabilities.operations = reference.capabilities.operations.filter((o) => o !== "exportJournal");
    await route.fulfill({ response: answer, json: reference });
  });
  await openApp("#log");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Экспорт CSV" }).click();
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
  await page.locator("#tree").getByText("Операции").click();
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
  await page.getByRole("button", { name: "Экспорт CSV" }).click();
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
