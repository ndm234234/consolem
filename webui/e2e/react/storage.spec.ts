import type { Page } from "@playwright/test";
import { clickApply, countdownUntil, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const DOMAIN = id(10000001);
const SERVER = id(20000001);
const ARCHIVE = id(50000001);
const NETWORK = id(50000009);
const VOLUME = id(60000001);
const EDGE = id(30000029);
const EDGE_ALL = id(30000042);

interface Read {
  uid: string;
  kind: string;
  name: string;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Read;
const list = async (url: string, query: string) =>
  ((await (await fetch(`${url}/units?${query}`)).json()) as { items: Read[] }).items;
async function apply(page: Page, n: number) {
  await page.getByRole("button", { name: `Показать план (${n})` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Применить (${n})` })
    .click();
}

test("хранилище: глубина уходит на сервер через план", async ({ page, openApp, stand }) => {
  await openApp(`#node=${ARCHIVE}&tab=arch`);
  const days = page.getByLabel("Глубина", { exact: false }).first();
  const was = await days.inputValue();
  // Пустое поле и −3 — не «без ограничения»
  for (const value of ["", "-3"]) {
    await days.fill(value);
    await days.press("Enter");
    await expect(days).toHaveValue(was);
  }
  await days.fill("45");
  await page.getByLabel("Глубина", { exact: false }).first().press("Enter");
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, ARCHIVE)).properties["retentionDays"]).toBe(45);
});

test("том: «Только чтение» — через план", async ({ page, openApp, stand }) => {
  await openApp(`#node=${VOLUME}`);
  await page.getByRole("switch", { name: "Только чтение" }).click();
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, VOLUME)).properties["writeStopped"]).toBe(true);
});

test("встроенное хранилище: постоянная репликация", async ({ page, openApp, stand }) => {
  await openApp(`#node=${EDGE}&tab=rep`);
  await page.getByRole("radio", { name: "Забирать всё" }).click();
  await apply(page, 1);
  await expect
    .poll(async () => (await read(stand.url, EDGE)).properties["replication"])
    .toMatchObject({ mode: "all", archiveId: ARCHIVE });
});

test("камеры сервера: камера без записи получает хранилище — в план", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await page.getByRole("button", { name: /^Не пишут/ }).click();
  const row = page.locator(".srv-cam").first();
  await row.getByRole("combobox", { name: /^Хранилище: / }).selectOption({ label: "Хранилище — Офис" });
  await apply(page, 2);
  const free = async () =>
    (await list(stand.url, `implements=vms.camera/1&serverId=${SERVER}&limit=200`)).filter(
      (c) => c.properties["archiveId"] === null || c.properties["archiveId"] === undefined,
    ).length;
  await expect.poll(free).toBe(1);
});

test("новое хранилище: мастер на сервере создаёт хранилище с томом", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее" });
  await next.click();
  await wizard.getByLabel("Имя").fill("Архив из мастера");
  await next.click();
  await expect(wizard.getByText("Другие тома добавляют")).toBeVisible();
  await next.click();
  await expect(wizard.locator("dl")).toContainText("Архив из мастера");
  await wizard.getByRole("button", { name: "Создать хранилище" }).click();
  await expect(page.getByText("Хранилище создано")).toBeVisible();
  const made = (await list(stand.url, `implements=vms.archive/1&parentId=${SERVER}`)).find(
    (a) => a.name === "Архив из мастера",
  );
  expect(made?.properties["retentionDays"]).toBe(30);
  expect(await list(stand.url, `parentId=${made?.uid ?? ""}`)).toHaveLength(1);
});

test("мастер хранилища: черновик переживает перезагрузку, секрета в нём нет", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByText("Облачное", { exact: true }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Имя").fill("Черновик");
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Secret access key").fill("тайна");
  await wizard.getByRole("button", { name: "Закрыть" }).click();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("тайна");
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "Шаг 3 из 4: Первый том · Черновик" })).toBeVisible();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await wizard.getByRole("textbox", { name: "Бакет", exact: true }).fill("bucket-1");
  await expect(wizard.getByText("Ввести пароль или секрет снова")).toBeVisible();
  await wizard.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("button", { name: "Удалить черновик" }).last().click();
  await expect(wizard).toHaveCount(0);
  await expect(page.locator(".dc-dock")).toHaveCount(0);
});

test("срез «Хранилища»: таблица домена, отбор и поиск", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=stor&slice=arch`);
  const rows = page.locator(".as-tbl tbody tr");
  await page.getByRole("button", { name: /^На серверах/ }).click();
  await expect(rows).toHaveCount(6);
  await page.getByPlaceholder("Имя, сервер или диск…").fill("КПП");
  await expect(rows).toHaveCount(1);
  await rows.first().getByText("Хранилище — КПП").click();
  await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Хранилище — КПП");
});

test("встроенные хранилища домена: отбор по состоянию", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=edges&slice=arch`);
  await page
    .locator("main")
    .getByRole("button", { name: /^Фильтр списка/ })
    .click();
  await page.getByRole("button", { name: /^записи потеряны/ }).click();
  await expect(page.locator(".eo-tbl tbody tr")).toHaveCount(2);
  await expect(page.getByText("Показано 2 из 32")).toBeVisible();
});

test("система не ведёт историю пропусков (нет gaps): экраны о пропусках молчат", async ({ page, openApp }) => {
  await openApp(`#node=${EDGE_ALL}&tab=rep`);
  await expect(page.getByText("Пропусков за 7 дней нет.")).toBeVisible();
  // Контракт 0.82.0: gaps у хранилища и у камеры регистратора необязателен
  const strip = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(strip)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v)
              .filter(([k]) => k !== "gaps")
              .map(([k, x]) => [k, strip(x)]),
          )
        : v;
  await page.route(/\/units(\/|\?)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: strip(await response.json()) });
  });
  await openApp(`?nogaps#node=${EDGE_ALL}&tab=rep`);
  await expect(page.getByText("За сутки сервер забрал")).toBeVisible();
  await expect(page.getByText(/Пропуск(ов)? /)).toHaveCount(0);
  await openApp(`?nogaps=2#node=${DOMAIN}&tab=edges&slice=arch`);
  await page.getByText("Что значат состояния").click();
  await expect(page.getByText("Сервер забрал всё, что должен был забрать.", { exact: true })).toBeVisible();
  await expect(page.getByText("Пропусков в архиве нет")).toHaveCount(0);
});

test("удаление хранилища: по умолчанию файлы записей остаются", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${NETWORK}&tab=arch`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: /Удалить/ }).click();
  const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await expect(ask.getByLabel(/^Оставить файлы записей/)).toBeChecked();
  await ask.getByLabel(/^Удалить файлы записей/).check();
  await expect(ask.getByLabel(/^Оставить файлы записей/)).not.toBeChecked();
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  await page.clock.runFor(9_000); // ещё секунда идёт сама: уведомление видно всего несколько секунд
  await expect(page.getByText("Хранилище удалено. Консоль удалила и файлы записей.")).toBeVisible();
  expect((await fetch(`${stand.url}/units/${NETWORK}`)).status).toBe(404);
});

test("удаление тома: назад к томам хранилища, «Том удалён», шаг плана помечает строку дерева", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp(`#node=${ARCHIVE}&tab=arch`);
  // Новый том в плане — строка хранилища в дереве «не применено», как в старой
  await page.getByRole("button", { name: "Том", exact: true }).click();
  // Хранилище с шифрованием: том ждёт ключ
  await page.getByRole("dialog").getByRole("button", { name: "Сгенерировать" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Добавить в план" }).click();
  await expect(page.getByRole("treeitem", { name: /Хранилище — Офис/, selected: true })).toContainText("не применено");
  await page.getByRole("button", { name: "Сбросить" }).click();
  await openApp(`#node=${VOLUME}`);
  await expect(page.getByRole("combobox", { name: "Диск" })).toContainText("— уже том этого хранилища");
  await page.getByRole("button", { name: "Удалить том" }).click();
  const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  await page.clock.runFor(9_000);
  await expect(page.getByText("Том удалён. Консоль оставила файлы записей.")).toBeVisible();
  await expect(page.getByText("Параметры хранилища")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Имя" })).toHaveValue("Хранилище — Офис");
  expect((await fetch(`${stand.url}/units/${VOLUME}`)).status).toBe(404);
});

test("открыт том, а удалили его хранилище: открывается место хранилища", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${ARCHIVE}&tab=arch`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: /Удалить/ }).click();
  const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  // Пока идёт отсчёт, человек открыл том
  await page.evaluate(`location.hash = "#node=${VOLUME}"`);
  await expect(page.getByRole("combobox", { name: "Диск" })).toBeVisible();
  await page.clock.runFor(9_000);
  await expect(page.getByText(/Хранилище удалено/)).toBeVisible();
  expect((await fetch(`${stand.url}/units/${VOLUME}`)).status).toBe(404);
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toHaveText(/Сервер — Офис$/);
});

test("том на NAS: сервер ищет записи, когда пароль введён до конца", async ({ page, openApp }) => {
  const asked: unknown[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/actions/findVolumes")) asked.push((r.postDataJSON() as { params: unknown }).params);
  });
  await openApp(`#node=${NETWORK}&tab=arch`);
  await page.getByRole("button", { name: "Том", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /с записями/ }).click();
  await dialog.getByLabel("Пользователь").fill("nas01\\vms");
  await dialog.getByLabel("Пароль").fill("секрет");
  await dialog.getByLabel("Путь к папке").pressSequentially("\\\\nas01\\vms");
  await dialog.getByLabel("Путь к папке").press("Enter");
  await expect.poll(() => asked).toEqual([expect.objectContaining({ password: "секрет", disk: "\\\\nas01\\vms" })]);
});

test("камеры сервера: поиск по производителю и таблица файлом", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=disk`);
  const rows = page.locator(".srv-cam");
  const search = page.getByRole("main").getByPlaceholder("Имя, IP, MAC, производитель, модель…");
  await search.fill("Sony");
  await expect(rows).toHaveCount(1);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Сохранить в CSV" }).click();
  expect((await saved).suggestedFilename()).toContain("_devices.csv");
  await search.fill("");
  await expect(rows).toHaveCount(10);
});

test("том: меньший объём — план, потом вопрос", async ({ page, openApp, stand }) => {
  await openApp(`#node=${VOLUME}`);
  const before = (await read(stand.url, VOLUME)).properties["sizeBytes"] as number;
  const size = page.locator("main").getByRole("spinbutton", { name: /Объём|Размер/ });
  await size.fill("1");
  await size.press("Enter");
  // Имя тома идёт за его местом, как в старой: «Имя, Объём»
  await apply(page, 2);
  await page.getByRole("dialog").getByRole("button", { name: "Уменьшить" }).click();
  await expect.poll(async () => (await read(stand.url, VOLUME)).properties["sizeBytes"]).toBeLessThan(before);
});
test("встроенное хранилище: окно нового правила; отмена возвращает", async ({ page, openApp }) => {
  await openApp(`#node=${EDGE}&tab=rep`);
  await page.getByRole("button", { name: /Заполнять пропуски/ }).click();
  const dialog = page.getByRole("dialog", { name: "Новое правило" });
  await expect(dialog.getByRole("radio", { name: /Связь вернулась/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(page.getByRole("button", { name: /Заполнять пропуски/ })).toBeVisible();
  await expect(page.locator(".dc-dock")).toHaveCount(0);
});

test("встроенное хранилище: правило по шаблону — с камерами этого хранилища", async ({ page, openApp, stand }) => {
  const rules = async () =>
    ((await (await fetch(`${stand.url}/rules?limit=1000`)).json()) as { items: { id: string }[] }).items;
  const before = new Set((await rules()).map((r) => r.id));
  await openApp(`#node=${EDGE}&tab=rep`);
  await page.getByRole("button", { name: /Заполнять пропуски/ }).click();
  const dialog = page.getByRole("dialog", { name: "Новое правило" });
  const camera = (await read(stand.url, EDGE)) as { parentId?: string | null };
  const { name } = (await read(stand.url, camera.parentId ?? "")) as { name?: string };
  await expect(dialog).toContainText(`Консоль подставила камеры встроенного хранилища. «${name ?? "?"}»`);
  await dialog.getByRole("button", { name: "Создать правило" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Связь вернулась");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect.poll(async () => (await rules()).filter((r) => !before.has(r.id)).length).toBe(1);
  const made = (await rules()).find((r) => !before.has(r.id));
  expect(made).toMatchObject({
    triggers: [{ event: "device.restored", target: { include: [{ uid: camera.parentId }] } }],
    steps: [{ action: "replicate" }],
  });
});

// И-143: удалили сетевое хранилище, а дерево переключалось на «Оборудование»
test("удалили хранилище в срезе «Хранилища»: дерево остаётся в этом срезе", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${NETWORK}&tab=arch&slice=arch`);
  const slice = page.locator("#aside").getByRole("button", { name: /^Хранилища \d/ });
  await expect(slice).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: /Удалить/ }).click();
  const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить", exact: true }).click();
  await countdownUntil(page, page.getByText(/^Хранилище удалено/));
  expect((await fetch(`${stand.url}/units/${NETWORK}`)).status).toBe(404);
  await expect(page.getByRole("treeitem", { selected: true })).toContainText("Домен 1");
  await expect(slice).toHaveAttribute("aria-pressed", "true");
});
