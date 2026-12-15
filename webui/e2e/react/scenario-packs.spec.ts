import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Пакеты, программы которых запускают задания (из прототипа 159). В старой консоли их нет
test.use({ ui: "new" });

const zip = (name: string, text = "abc") => ({ name, mimeType: "application/zip", buffer: Buffer.from(text) });
const packRow = (page: Page, name: string, version: string) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name, exact: true }) })
    .filter({ has: page.getByRole("cell", { name: version, exact: true }) });
const look = (page: Page, name: RegExp) =>
  page.getByRole("radiogroup", { name: "Что показать" }).getByRole("radio", { name });
async function openTasks(page: Page) {
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("treeitem", { name: /^Задания/ }).click();
}
async function choose(page: Page, file: ReturnType<typeof zip>) {
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file]").setInputFiles(file);
  await expect(dialog.getByText(file.name, { exact: true })).toBeVisible();
}
const install = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Установить", exact: true });
const shot = async (page: Page, name: string) => {
  if (process.env["SHOT"]) await page.screenshot({ path: `${process.env["SHOT"]}${name}.png` });
};
interface Packs {
  items: { uid: string; name: string; properties: { version: string; packageId?: string } }[];
}
const read = async (url: string, kind: string) =>
  ((await (await fetch(`${url}/units?kind=${kind}`)).json()) as Packs).items;

test("установить пакет: битый архив, чужое содержимое, новая версия видна в списке", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("", "agents");
  await openTasks(page);
  await expect(look(page, /^Задания · 5/)).toBeChecked();
  await page.getByRole("button", { name: "Установить пакет…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(install(page)).toBeDisabled();
  await expect(dialog).toContainText("Чтобы установить пакет, указать «Архив»");
  await shot(page, "1-dialog");

  await choose(page, zip("битый.zip"));
  await install(page).click();
  await expect(dialog.getByText("Архив: архив повреждён или это не пакет")).toBeVisible();
  await choose(page, zip("codegen-1.0.zip"));
  await expect(dialog.getByText("архив повреждён")).toHaveCount(0);
  await install(page).click();
  await expect(dialog.getByText("эта версия уже установлена с другим содержимым")).toBeVisible();
  await shot(page, "2-refused");

  await choose(page, zip("codegen-1.1.zip"));
  await install(page).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Пакет codegen 1.1 установлен")).toBeVisible();
  // Страница показывает пакеты: новая версия — первой
  await expect(look(page, /^Пакеты · 2/)).toBeChecked();
  await expect(page.getByRole("row").nth(1)).toContainText("1.1");
  await shot(page, "3-packs");
  expect((await read(stand.url, "agent.package")).map((p) => p.properties.version).sort()).toEqual(["1.0", "1.1"]);

  // Тот же архив ещё раз — не ошибка и не второй пакет
  await page.getByRole("button", { name: "Установить пакет…" }).click();
  await choose(page, zip("codegen-1.1.zip"));
  await install(page).click();
  await expect(page.getByText("Пакет codegen 1.1 уже был установлен")).toBeVisible();
  await expect(look(page, /^Пакеты · 2/)).toBeVisible();
});

test("перевести задание на новую версию и удалить старую", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await openTasks(page);
  await look(page, /^Пакеты/).click();
  // Пакет с заданиями удалить нельзя, подсказка называет их
  const old = packRow(page, "codegen", "1.0");
  await expect(old.getByRole("button", { name: "Удалить codegen 1.0" })).toBeDisabled();
  await expect(old.getByRole("button", { name: "Удалить codegen 1.0" })).toHaveAccessibleDescription(
    /^Пакет используют задания: Написать код\./,
  );
  await old.getByRole("button", { name: "Удалить codegen 1.0" }).click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Число открывает задания пакета
  await old.getByRole("button", { name: "Задания пакета codegen 1.0: 1" }).click();
  await expect(look(page, /^Задания/)).toBeChecked();
  await expect(page.getByPlaceholder("Имя, код или пакет")).toHaveValue("codegen 1.0");
  await expect(page.getByRole("row")).toHaveCount(2);
  await page.getByRole("button", { name: "Написать код", exact: true }).click();

  // Из карточки задания: новая версия сразу есть в выборе
  const card = page.getByRole("region", { name: "Что запускает", exact: true });
  await expect(card.getByLabel("Пакет").locator("option:checked")).toHaveText("codegen 1.0");
  await card.getByRole("button", { name: "Установить пакет…" }).click();
  await choose(page, zip("codegen-2.0.zip"));
  await install(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await card.getByLabel("Пакет").selectOption({ label: "codegen 2.0" });
  await shot(page, "4-card");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog")).toContainText("codegen 1.0");
  await expect(page.getByRole("dialog")).toContainText("codegen 2.0");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Старую версию больше никто не запускает
  await page.getByRole("treeitem", { name: /^Задания/ }).click();
  await look(page, /^Пакеты/).click();
  await old.getByRole("button", { name: "Удалить codegen 1.0" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Система удалит пакет «codegen 1.0»");
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(old).toContainText("удаляется");
  await expect(old).toHaveCount(0, { timeout: 15_000 });
  await expect(look(page, /^Пакеты · 1/)).toBeVisible();
  const left = await read(stand.url, "agent.package");
  expect(left.map((p) => p.properties.version)).toEqual(["2.0"]);
  const write = (await read(stand.url, "work.step")).find((u) => u.name === "Написать код");
  expect(write?.properties.packageId).toBe(left[0]?.uid);
});

test("«Сценарий и другое» → «Пакет»: список пакетов и окно установки", async ({ page, openApp }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: "Пакет", exact: true }).click();
  await expect(install(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(look(page, /^Пакеты · 1/)).toBeChecked();
});

test("окно закрыли во время установки: итог — уведомлением, страница прежняя", async ({ page, openApp }) => {
  await openApp("", "agents");
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route("**/kinds/agent.package/actions/install", async (route) => {
    await held;
    await route.continue();
  });
  await openTasks(page);
  await page.getByRole("button", { name: "Установить пакет…" }).click();
  await choose(page, zip("review-2.1.zip"));
  await install(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Система устанавливает пакет");
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
  release();
  await expect(page.getByText("Пакет review 2.1 установлен")).toBeVisible();
  await expect(look(page, /^Задания/)).toBeChecked();
  await expect(look(page, /^Пакеты · 2/)).toBeVisible();
});

test("среды пакета — своей колонкой; нет команды install — о пакетах ни слова", async ({ page, openApp }) => {
  let bare = false;
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as {
      items: { kind: string; actions?: unknown[]; schema: { properties: Record<string, unknown> } }[];
    };
    const pack = body.items.find((k) => k.kind === "agent.package");
    if (pack && bare) pack.actions = [];
    const places = {
      type: "array",
      items: { type: "string" },
      readOnly: true,
      "x-label": { text: "Среды", lang: "ru" },
    };
    if (pack && !bare) pack.schema.properties["places"] = places;
    await route.fulfill({ response: res, json: body });
  });
  await page.route(/\/units\?.*kind=agent\.package/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items: { properties: Record<string, unknown> }[] };
    for (const u of body.items) u.properties["places"] = ["Стенд", "Сборка"];
    await route.fulfill({ response: res, json: body });
  });
  await openApp("", "agents");
  await openTasks(page);
  await look(page, /^Пакеты/).click();
  await expect(page.getByRole("columnheader", { name: "Среды" })).toBeVisible();
  await expect(packRow(page, "codegen", "1.0")).toContainText("Стенд, Сборка");

  bare = true;
  await page.reload();
  await openTasks(page);
  // Колонка «Пакет» прежняя
  await expect(page.getByRole("row", { name: /Написать код/ })).toContainText("codegen");
  await expect(page.getByRole("button", { name: "Установить пакет…" })).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Что показать" })).toHaveCount(0);
});

test("Enter на выборе файла не ставит прежний архив", async ({ page, openApp }) => {
  let sent = 0;
  await page.route("**/actions/install", async (route) => {
    sent++;
    await route.continue();
  });
  await openApp("", "agents");
  await openTasks(page);
  await page.getByRole("button", { name: "Установить пакет…" }).click();
  await choose(page, zip("codegen-1.1.zip"));
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("dialog").locator("input[type=file]").press("Enter");
  await chooser;
  await expect(install(page)).toBeEnabled();
  expect(sent).toBe(0);
});

test("пакет установлен, а список не прочитался: это не отказ установки", async ({ page, openApp, stand }) => {
  await openApp("", "agents");
  await openTasks(page);
  await page.getByRole("button", { name: "Установить пакет…" }).click();
  await choose(page, zip("codegen-1.1.zip"));
  await page.route(/\/units\?.*kind=agent\.package/, (route) => route.fulfill({ status: 503, json: {} }));
  await install(page).click();
  await expect(page.getByText("Пакет codegen 1.1 установлен")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await read(stand.url, "agent.package")).toHaveLength(2);
});

test("несохранённое расписание: сначала вопрос, потом окно установки", async ({ page, openApp }) => {
  await openApp("", "agents");
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: "Расписание", exact: true }).click();
  await page.getByRole("textbox", { name: "Название", exact: true }).fill("Черновик");
  await page.getByRole("button", { name: "Сценарий и другое" }).click();
  await page.getByRole("menuitem", { name: "Пакет", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveCount(1);
  await expect(install(page)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(install(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(look(page, /^Пакеты · 1/)).toBeVisible();
});

test("сервер не дал удалить пакет: причина — словами, пакет на месте", async ({ page, openApp }) => {
  await openApp("", "agents");
  await openTasks(page);
  await page.getByRole("button", { name: "Установить пакет…" }).click();
  await choose(page, zip("codegen-1.1.zip"));
  await install(page).click();
  await expect(look(page, /^Пакеты · 2/)).toBeChecked();
  await page.route("**/objects/delete", async (route) => {
    const { items } = route.request().postDataJSON() as { items: { id: string }[] };
    await route.fulfill({ json: { done: [], failed: items.map(({ id }) => ({ id, code: "IN_USE" })) } });
  });
  await page.getByRole("button", { name: "Удалить codegen 1.1" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByText("Не удалено: 1. этим пользуются другие объекты или правила")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "Удалить codegen 1.1" })).toBeEnabled();
});
