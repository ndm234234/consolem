import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Окно «Выбрать события», группы событий и хранилище — источник событий тома (из прототипа 149, 8b9b6d87)
const main = (page: Page) => page.locator("#main");
async function newRule(page: Page) {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
}
async function addEvent(page: Page, label: string) {
  const list = main(page).getByLabel("Добавить событие", { exact: true });
  const value = await list
    .locator("option")
    .filter({ hasText: new RegExp(`^${label}$`) })
    .first()
    .getAttribute("value");
  await list.selectOption({ value: value ?? "" });
}
const read = async <T>(url: string): Promise<T> => (await (await fetch(url)).json()) as T;
interface Trigger {
  event: string;
  target: { include: { area?: string; uid: string }[] } | null;
}
interface Rule {
  whenLogic?: string;
  triggers: Trigger[];
}
/** Новое правило — на сервер; ответ — правило, которое нашёл found */
async function apply(page: Page, url: string, found: (r: Rule) => boolean): Promise<Rule> {
  await page.getByRole("radio", { name: "Выключено" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("button", { name: /^Применить/ })
    .last()
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const { items } = await read<{ items: Rule[] }>(`${url}/rules`);
  const made = items.find(found);
  if (!made) throw new Error("Нового правила нет на сервере");
  return made;
}

test("группы событий: СКУД отдельно, «Работоспособность» по подгруппам", async ({ page, openApp }) => {
  await openApp();
  await newRule(page);
  const optgroups = main(page).getByLabel("Добавить событие", { exact: true }).locator("optgroup");
  const groups: (string | null)[] = [];
  for (let i = 0; i < (await optgroups.count()); i++) groups.push(await optgroups.nth(i).getAttribute("label"));
  expect(groups.slice(0, 13)).toEqual([
    "Детекторы и распознавание",
    "Тревоги",
    "СКУД: входы",
    "СКУД: выходы",
    "СКУД: события",
    "Работоспособность: архивы",
    "Работоспособность: камеры, связь",
    "Работоспособность: серверы, нагрузка",
    "Работоспособность: серверы, связь и лицензия",
    "Камера: состояние",
    "Запись и архив",
    "Источники событий",
    "Расписание",
  ]);
});

test("«Несколько событий…»: подгруппы, частичная отметка, связка «или», «Где» — домен", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await newRule(page);
  await page.getByRole("button", { name: "Несколько событий…" }).click();
  // У старой окно — не dialog с именем: ищем на странице
  const dialog = page;
  await expect(page.getByText("Выбрать события", { exact: true })).toBeVisible();
  const group = (name: string) => dialog.getByRole("treeitem", { name: `Выбрать все события группы: ${name}` });
  const health = group("Работоспособность системы");
  await expect(health).toHaveAttribute("aria-checked", "false");
  await health.locator(".rl-tw").click();
  for (const name of ["Архивы", "Камеры: связь", "Серверы: нагрузка", "Серверы: связь и лицензия"])
    await expect(group(name)).toBeVisible();
  await expect(dialog.getByLabel("Где следить за событиями")).toHaveValue(/.+/);
  await expect(dialog.getByLabel("Где следить за событиями").locator("option:checked")).toHaveText(
    "Весь домен «Домен 1»",
  );
  await group("Архивы").click();
  await group("Серверы: нагрузка").click();
  await expect(health).toHaveAttribute("aria-checked", "mixed");
  await expect(dialog.getByText("Правило запустится от любого из 3 событий.")).toBeVisible();
  await dialog.getByRole("button", { name: "Добавить 3 события" }).click();
  await expect(main(page).getByLabel("Вид события 3")).toBeVisible();
  const rule = await apply(page, stand.url, (r) => r.triggers.some((x) => x.event === "load.high"));
  expect(rule.whenLogic).toBe("any");
  expect(rule.triggers.map((x) => x.event)).toEqual(["volume.error", "volume.ok", "load.high"]);
  for (const x of rule.triggers) expect(x.target?.include).toEqual([{ area: "domain", uid: expect.any(String) }]);
});

test("«Выбрать у каждого события позже», поиск, событие правила — «уже в правиле»", async ({ page, openApp }) => {
  await openApp();
  await newRule(page);
  await addEvent(page, "Детектор: движение");
  await page.getByRole("button", { name: "Несколько событий…" }).click();
  // У старой окно — не dialog с именем: ищем на странице
  const dialog = page;
  await expect(page.getByText("Выбрать события", { exact: true })).toBeVisible();
  await dialog.getByRole("textbox", { name: "Поиск событий" }).fill("движение");
  await expect(dialog.getByRole("treeitem", { name: /Детектор: движение/ })).toHaveAttribute("aria-disabled", "true");
  await expect(dialog.getByRole("treeitem", { name: /Детектор: движение/ })).toContainText("уже в правиле");
  await dialog.getByRole("textbox", { name: "Поиск событий" }).fill("Выход: включился");
  await dialog.getByRole("treeitem", { name: /^Выход: включился/ }).click();
  await dialog.getByLabel("Где следить за событиями").selectOption({ label: "Выбрать у каждого события позже" });
  await expect(dialog.getByText("Правило запустится от любого из 2 событий.")).toBeVisible();
  await expect(dialog.getByText("Связка событий станет «или».")).toBeVisible();
  await expect(dialog.getByText("Устройства каждого события выбрать в правиле.")).toBeVisible();
  await dialog.getByRole("button", { name: "Добавить 1 событие" }).click();
  await expect(main(page).getByLabel("Вид события 2").locator("option:checked")).toHaveText("Выход: включился");
});

test("событие тома: хранилище целиком — источник, частичная отметка от тома", async ({ page, openApp, stand }) => {
  await openApp();
  await newRule(page);
  await addEvent(page, "Архив: ошибка тома");
  await main(page)
    .getByRole("button", { name: /^Выбрать устройство/ })
    .first()
    .click();
  const dialog = page;
  await expect(page.getByText("Выбрать: тома")).toBeVisible();
  const folders = dialog.getByRole("button", { name: "Папки" });
  if ((await folders.getAttribute("aria-pressed")) !== "true") await folders.click();
  const stores = dialog.getByRole("treeitem", { name: "Хранилища", exact: true }).first();
  await stores.click();
  const store = dialog.getByRole("treeitem", { name: /^Хранилище — Офис/ });
  await expect(store).toContainText(/\d+ томов?:/);
  // Отдельный том — хранилище отмечено частично
  await store.locator(".rl-tw").click();
  const rows = dialog.getByRole("treeitem");
  const at = (await rows.allTextContents()).findIndex((x) => x.startsWith("Хранилище — Офис"));
  await rows.nth(at + 1).click();
  await expect(store).toHaveAttribute("aria-checked", "mixed");
  await rows.nth(at + 1).click();
  await expect(store).toHaveAttribute("aria-checked", "false");
  await store.click();
  await expect(store).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Готово" }).click();
  await expect(
    main(page)
      .getByText(/хранилища «Хранилище — Офис»/)
      .first(),
  ).toBeVisible();
  const rule = await apply(page, stand.url, (r) =>
    r.triggers.some((x) => x.event === "volume.error" && x.target?.include[0]?.area === "archive"),
  );
  expect(rule.triggers[0]?.target?.include).toEqual([{ area: "archive", uid: expect.any(String) }]);
});
