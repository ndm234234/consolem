import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Поля событий условия правила (из прототипа 146, d23b4ac5) и события копирования записей (365731ea)
const main = (page: Page) => page.locator("#main");
/** Пункт списка по тексту: подписи и порядок групп у консолей разные */
async function choose(select: Locator, text: RegExp) {
  // По значению и без перебора подписей: перебор пунктов длинного списка роняет страницу Firefox под Playwright
  const option = select.locator("option").filter({ hasText: text }).first();
  const value = await option.getAttribute("value", { timeout: 2000 }).catch(() => null);
  if (value === null) throw new Error(`В списке нет ${String(text)}`);
  await select.selectOption({ value });
}
async function newRule(page: Page, event: RegExp) {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await choose(main(page).getByLabel("Добавить событие"), event);
}
async function pick(page: Page, button: RegExp, name: string) {
  await main(page).getByRole("button", { name: button }).first().click();
  await page.getByRole("textbox", { name: "Поиск областей и устройств" }).fill(name);
  await page
    .getByRole("checkbox", { name: new RegExp(`^${name}`) })
    .first()
    .click();
  await page.getByRole("button", { name: "Готово" }).click();
}
const read = async <T>(url: string): Promise<T> => (await (await fetch(url)).json()) as T;

test("«То»: «Добавить действие…» — список без действия по умолчанию; тревога на событии реле — подсказка о камере", async ({
  page,
  openApp,
}) => {
  await openApp();
  await newRule(page, /^Выход: выключился$/);
  const add = main(page).getByRole("combobox", { name: "Добавить действие", exact: true });
  await expect(add.locator("option:checked")).toHaveText("Добавить действие…");
  await expect(main(page).getByLabel("Вид пункта 1")).toHaveCount(0);
  await add.selectOption({ label: "Поднять тревогу" });
  await expect(main(page).getByLabel("Вид пункта 1").locator("option:checked")).toHaveText("Поднять тревогу");
  await expect(
    main(page).getByText("Тревогу поднимает камера. Выбрать камеру, которая видит место события."),
  ).toBeVisible();
  await expect(add.locator("option:checked")).toHaveText("Добавить действие…");
  await pick(page, /^Выбрать камеру/, "Главный вход");
  await expect(main(page).getByText(/^Тревогу поднимает камера/)).toHaveCount(0);
});

test("событие записи: «Архив» — хранилища выбранной камеры, иначе все", async ({ page, openApp }) => {
  await openApp();
  await newRule(page, /^Запись: началась$/);
  const archive = main(page).getByRole("combobox", { name: "Архив", exact: true });
  await expect(archive.locator("option").first()).toHaveText("Архив: любой");
  const all = await archive.locator("option").count();
  expect(all).toBeGreaterThan(3);
  await pick(page, /^Выбрать камеру/, "Главный вход");
  await expect(archive.locator("option")).toHaveText(["Архив: любой", "Хранилище — Офис"]);
  await expect(
    main(page).getByText(
      "Список показывает только архивы выбранных камер. Если камеры не выбрали, список показывает все архивы.",
    ),
  ).toBeVisible();
  await archive.selectOption({ label: "Хранилище — Офис" });
  await expect(archive.locator("option:checked")).toHaveText("Хранилище — Офис");
});

test("поворотная камера: номер пресета — одно число от 1", async ({ page, openApp }) => {
  await openApp();
  await newRule(page, /^Поворотная камера: пришла в пресет$/);
  const preset = main(page).getByRole("spinbutton", { name: "Пресет" });
  await preset.fill("0");
  await preset.blur();
  await expect(main(page).getByText("Введите число не меньше 1.").first()).toBeVisible();
  await preset.fill("3");
  await preset.blur();
  await expect(main(page).getByText("Введите число не меньше 1.")).toHaveCount(0);

  // Окно выбора показывает только поворотные камеры
  await main(page)
    .getByRole("button", { name: /^Выбрать камеру/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Поиск областей и устройств" }).fill("вход");
  await expect(page.getByRole("checkbox", { name: /^Главный вход/ }).first()).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /^Служебный вход/ })).toHaveCount(0);
});

test("«Текст содержит»: слова в фигурных скобках, на сервере — список слов", async ({ page, openApp, stand, ui }) => {
  await openApp();
  await newRule(page, /источник событий: текст$/i);
  await pick(page, /^Выбрать/, "POS Retalix");
  const line = main(page).getByRole("combobox", { name: "Текст содержит" });
  // Пример — слова источника. Старая берёт их из прочитанного деревом: источник там не прочитан, примера нет
  if (ui === "new") await expect(line).toHaveAttribute("placeholder", "{ОТМЕНА} {СКИДКА}");
  await expect(
    main(page).getByText(
      "Правило сработает, если в тексте есть каждое слово в фигурных скобках. Если скобок нет, правило ищет всю фразу. Заглавные и строчные буквы правило не различает.",
    ),
  ).toBeVisible();
  await line.fill("{ }");
  await line.blur();
  await expect(main(page).getByText("Ввести слово или фразу.").first()).toBeVisible();
  await line.fill("чек {отмена}");
  await line.blur();
  await expect(line).toHaveValue("{чек} {отмена}");
  await expect(main(page).getByText("Ввести слово или фразу.")).toHaveCount(0);

  await main(page)
    .getByRole("combobox", { name: "Добавить действие", exact: true })
    .selectOption({ label: "Записывать" });
  await pick(page, /^Выбрать камеру/, "Главный вход");
  await page.getByRole("radio", { name: "Выключено" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  // У старой окно плана — не dialog
  await page
    .getByRole("button", { name: /^Применить/ })
    .last()
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const { items } = await read<{ items: { triggers: { event: string; match: object }[] }[] }>(`${stand.url}/rules`);
  const made = items.find((r) => r.triggers.some((x) => x.event === "text" && "line" in x.match));
  expect(made?.triggers[0]?.match).toEqual({ line: { contains: ["чек", "отмена"] } });
});

test("поиск события: по виду объекта, по имени источника и по слову «репликация»", async ({ page, openApp }) => {
  await openApp();
  await newRule(page, /^Детектор: движение$/);
  const list = main(page).getByRole("combobox", { name: "Добавить событие", exact: true });
  const find = async (q: string) => {
    await list.click();
    await page.keyboard.type(q);
    await expect(page.getByText(/^Показано \d+ из \d+$/)).toBeVisible();
  };
  const found = (name: RegExp) => page.locator(".cbx-o").filter({ hasText: name });
  await find("реле");
  await expect(found(/^Выход: выключился/)).toBeVisible();
  await page.keyboard.press("Escape");
  await find("POS");
  await expect(found(/источник событий: текст/i)).toBeVisible();
  await page.keyboard.press("Escape");
  await find("копир");
  await expect(found(/^Копирование записей: /)).toHaveCount(3);
  await page.keyboard.press("Escape");
  await find("реплик");
  await expect(found(/^Копирование записей: сервер не смог забрать записи/)).toBeVisible();
  // Слово только ищет: подсказки «есть значение «репликация»» нет
  await expect(page.getByText(/есть значение «репликац/i)).toHaveCount(0);
});
