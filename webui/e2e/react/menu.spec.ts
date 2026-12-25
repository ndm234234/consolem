import type { Page } from "@playwright/test";
import { countdownUntil, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem").filter({ hasText: name }).first();
const exists = async (url: string, name: string) =>
  ((await (await fetch(`${url}/units?kind=folder&limit=1000`)).json()) as { items: { name: string }[] }).items.some(
    (u) => u.name === name,
  );

test("меню строки: переименовать — правка ждёт плана", async ({ page, openApp }) => {
  await openApp();
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переименовать" }).click();
  // Поле открывается, когда консоль прочитала право на объект
  await expect(page.getByRole("treeitem").getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Обход");
  await page.keyboard.press("Enter");
  await expect(row(page, /^Обход/).locator(".draft-chip")).toBeVisible();
});

test("удаление: ввод числа, отсчёт, отмена и удаление", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp();
  const ask = async () => {
    await row(page, "Инвентаризация").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Удалить папку" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Удалить" })).toBeDisabled();
    await dialog.getByRole("textbox").fill("1");
    await dialog.getByRole("button", { name: "Удалить" }).click();
  };
  await ask();
  await expect(page.getByText(/удаление через/)).toBeVisible();
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(page.getByText(/удаление через/)).toHaveCount(0);
  expect(await exists(stand.url, "Инвентаризация")).toBe(true);
  await ask();
  await countdownUntil(page, page.getByText("«Инвентаризация» — удалено"));
  await expect(row(page, "Инвентаризация")).toHaveCount(0);
  expect(await exists(stand.url, "Инвентаризация")).toBe(false);
});

test("перенос папки: вырезать и вставить", async ({ page, openApp }) => {
  await openApp();
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: /Вырезать/ }).click();
  await row(page, "Инвентаризация").click({ button: "right" });
  await page.getByRole("menuitem", { name: /Вставить сюда/ }).click();
  await expect(page.getByText("Перенос в «Инвентаризация» ждёт в плане: папка «Ночной обход»")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toBeVisible();
});

test("микрофон переносят к другой камере через план", async ({ page, openApp, stand }) => {
  const mic = "30000014-0000-4000-8000-000000000000";
  const parent = async () =>
    ((await (await fetch(`${stand.url}/units/${mic}`)).json()) as { parentId: string }).parentId;
  const was = await parent();
  await openApp(`#node=${mic}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Перенести к камере…" }).click();
  await page.getByLabel("Найти камеру").fill("Вид на полосу");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByRole("dialog").getByText("Перенести к камере")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect.poll(parent).not.toBe(was);
});

test("«Ещё» открыли раньше, чем прочитан родитель: пункты приходят в открытое меню", async ({
  page,
  openApp,
  stand,
}) => {
  const mic = "30000014-0000-4000-8000-000000000000";
  const { parentId } = (await (await fetch(`${stand.url}/units/${mic}`)).json()) as { parentId: string };
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(new RegExp(`/units/${parentId}(\\?|$)`), async (route) => {
    await held;
    await route.continue();
  });
  await openApp(`#node=${mic}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await expect(page.getByRole("menuitem", { name: "Переименовать" })).toBeVisible();
  release();
  await expect(page.getByRole("menuitem", { name: "Перенести к камере…" })).toBeVisible();
});

test("крестик закрывает окно, план остаётся; у вопроса крестика нет", async ({ page, openApp }) => {
  await openApp("#node=30000082-0000-4000-8000-000000000000&tab=gen");
  await page.getByLabel("Порт", { exact: true }).fill("2556");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog", { name: /^План/ });
  const cross = plan.getByRole("button", { name: "Закрыть", exact: true });
  await expect(cross).toBeVisible();
  await expect(cross).not.toBeFocused();
  await cross.click();
  await expect(plan).toHaveCount(0);
  await expect(page.locator("#cardFoot")).toContainText("Не применено");
  await row(page, "Ночной обход").click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Удалить/ }).click();
  const ask = page.getByRole("dialog", { name: /Удалить/ });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole("button", { name: "Закрыть", exact: true })).toHaveCount(0);
});

// Находки сценариев целей 2026-12-18 (docs/tests-reorg.md, 10.6): «Переименовать» без строки в дереве ничего не делал,
// у детектора пути не было, у тома пункт молча пропадал
test.describe("«Переименовать», а строки в дереве нет", () => {
  const nameIn = (page: Page) => page.getByRole("main").getByRole("textbox", { name: "Имя", exact: true });
  const rename = async (page: Page) => {
    await page.getByRole("main").getByRole("button", { name: "Ещё", exact: true }).click();
    await page.getByRole("menuitem", { name: "Переименовать", exact: true }).click();
  };

  test("поток и объект без родителя: фокус в поле «Имя» карточки", async ({ page, openApp }) => {
    for (const uid of ["30000013-0001-4000-8000-000000000000", "30000301-0000-4000-8000-000000000000"]) {
      await openApp(`#node=${uid}`);
      await expect(page.getByRole("treeitem", { selected: true })).toHaveCount(0);
      await rename(page);
      await expect(nameIn(page)).toBeFocused();
      await page.keyboard.type("Новое имя");
      await expect(page.locator("#cardFoot")).toContainText(/Не применено: 1 изменение — имя/i);
    }
  });

  test("хранилище в «Папках»: «Все параметры» и фокус в поле «Имя»", async ({ page, openApp }) => {
    await openApp("#node=50000003-0000-4000-8000-000000000000&slice=all&group=folder");
    await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Хранилище — Филиал");
    // Ссылка раскрывает путь к хранилищу и сама переходит на серверы. «Папки» человек включает после этого:
    // «Переименовать» его группировку не меняет
    const folders = page.locator("#viewBtn");
    await expect(folders).toHaveAttribute("aria-pressed", "false");
    await folders.click();
    await expect(folders).toHaveAttribute("aria-pressed", "true");
    await rename(page);
    // Если путь в этой группировке есть, а ветка строку не рисует, дерево ждёт её до 3 с
    await expect(nameIn(page)).toBeFocused({ timeout: 10_000 });
    await expect(page.getByText(/^Все параметры вида/)).toBeVisible();
    await expect(nameIn(page)).toHaveValue("Хранилище — Филиал");
    await expect(folders).toHaveAttribute("aria-pressed", "true");
  });

  test("короткое имя, строку скрыл поиск: фокус в поле короткого имени", async ({ page, openApp }) => {
    await openApp("#node=30000121-0000-4000-8000-000000000000&tab=gen");
    await page.getByRole("combobox", { name: "Поиск" }).fill("Склад");
    await expect(page.getByRole("treeitem", { selected: true })).toHaveCount(0);
    await page.getByRole("main").getByRole("button", { name: "Ещё", exact: true }).click();
    await page.getByRole("menuitem", { name: "Изменить короткое имя", exact: true }).click();
    const field = page.getByRole("main").getByRole("textbox").and(page.locator(":focus"));
    await expect(field).toHaveValue("21");
    await page.keyboard.type("7");
    await expect(page.locator("#cardFoot")).toContainText(/Не применено: 1 изменение/i);
  });

  test("новая папка, строку скрыл поиск: сразу «Все параметры» и фокус в «Имя»", async ({ page, openApp }) => {
    await openApp();
    const search = page.getByRole("combobox", { name: "Поиск" });
    await search.fill("Главный вход");
    await expect(page.getByText(/^Найдено: \d/)).toBeVisible();
    await row(page, "Ночной обход").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Создать подпапку" }).click();
    await expect(nameIn(page)).toBeFocused();
    await expect(nameIn(page)).toHaveValue("Новая папка");
    await expect(search).toHaveValue("Главный вход");
    await page.keyboard.type("Обход крыши");
    await expect(page.locator("#cardFoot")).toContainText(/Не применено: 1 изменение — имя/i);
    // Поиск сняли: папка на месте, второго поля имени в строке нет
    await search.fill("");
    await expect(row(page, "Обход крыши").locator(".draft-chip")).toBeVisible();
    await expect(page.getByRole("treeitem").getByRole("textbox")).toHaveCount(0);
  });

  test("папка, строку скрыл поиск: «Ещё» → «Переименовать» — «Все параметры» и фокус в «Имя»", async ({
    page,
    openApp,
  }) => {
    await openApp();
    await row(page, "Ночной обход").click();
    await page.getByRole("combobox", { name: "Поиск" }).fill("Склад КПП");
    await expect(page.getByText(/^Найдено: \d/)).toBeVisible();
    await expect(row(page, "Ночной обход")).toHaveCount(0);
    await rename(page);
    await expect(nameIn(page)).toBeFocused();
    await expect(nameIn(page)).toHaveValue("Ночной обход");
    await page.getByRole("button", { name: "Вернуться к настройке" }).click();
    await expect(page.locator("#flCard")).toBeVisible();
  });

  test("новая папка без поиска: поле имени в её строке", async ({ page, openApp }) => {
    await openApp();
    await row(page, "Ночной обход").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Создать подпапку" }).click();
    const field = page.getByRole("treeitem").getByRole("textbox");
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("Новая папка");
  });

  test("детектор: пункт в меню строки, «Имя» в «Все параметры» правится", async ({ page, openApp }) => {
    const det = "30000016-0000-4000-8000-000000000000";
    await openApp(`#node=${det}`);
    // Имя в шапке окна детектора правится сразу, как поле «Имя» других карточек
    const head = page.getByRole("main").getByRole("textbox", { name: "Имя", exact: true }).first();
    await head.fill("Движение у входа");
    await expect(page.locator("#cardFoot")).toContainText(/Не применено: 1 изменение/i);
    await page.locator("#cardFoot").getByRole("button", { name: "Сбросить", exact: true }).click();
    await expect(head).toHaveValue("Детектор движения");
    await page.getByRole("treeitem", { selected: true }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Переименовать", exact: true }).click();
    await expect(page.getByRole("treeitem").getByRole("textbox")).toBeFocused();
    await page.keyboard.press("Escape");
    await openApp(`#node=${det}&form=all`);
    await expect(nameIn(page)).toBeEditable();
    await expect(page.getByText("Имя меняют в настройке")).toHaveCount(0);
  });

  test("том: пункт недоступен и называет путь", async ({ page, openApp }) => {
    await openApp("#node=60000001-0000-4000-8000-000000000000");
    await page.getByRole("main").getByRole("button", { name: "Ещё", exact: true }).click();
    const item = page.getByRole("menuitem", { name: /^Переименовать/ });
    await expect(item).toHaveAttribute("aria-disabled", "true");
    await expect(item).toContainText(
      "Имя тома совпадает с его местом. Чтобы изменить имя, изменить место тома в его карточке",
    );
  });
});
