import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

test("поиск: сужает дерево, Esc, шаг F3", async ({ page, openApp }) => {
  await openApp();
  const field = page.getByRole("combobox", { name: "Поиск" });
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(field).toBeFocused();
  await page.keyboard.type("вход");
  const found = page.locator("#filtHint");
  await expect(found).toContainText(/Найдено: \d+/);
  await expect(page.getByRole("treeitem").filter({ hasText: /вход/i }).first()).toBeVisible();
  await page.keyboard.press("F3");
  await expect(found).toContainText(/Результат 1 из/);
  await field.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(found).toHaveCount(0);
  await expect(field).toHaveValue("");
});

test("фильтр состояния и домена", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Все статусы" }).click();
  await page.getByRole("menuitemradio", { name: "Нет сигнала" }).click();
  await expect(page.locator("#filtHint")).toContainText(/Найдено: \d+/);
  await page.getByRole("button", { name: "Нет сигнала" }).click();
  await page.getByRole("menuitemradio", { name: "Все статусы" }).click();
  await page.getByRole("button", { name: "Все домены" }).click();
  await page.getByRole("menuitemradio", { name: "Домен 2" }).click();
  await expect(page.getByRole("treeitem", { name: "Домен 1" })).toHaveCount(0);
  await expect(page.getByRole("treeitem", { name: "Домен 2" })).toBeVisible();
});

test("поиск находит вкладку открытого объекта", async ({ page, openApp }) => {
  await openApp();
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await page.getByRole("combobox", { name: "Поиск" }).fill("топол");
  await page.getByRole("option", { name: /Топология.*Закладка/ }).click();
  await expect(page.locator(".tab.on")).toHaveText("Топология");
});

test("найдено много — список с путями, «Искать дальше»; мало — дерево", async ({ page, openApp }) => {
  // Одно ожидание ниже — до 45 с, а предел теста локально 30 с
  test.setTimeout(90_000);
  await openApp("", "large");
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await page.getByRole("combobox", { name: "Поиск" }).fill("камера");
  const hint = page.locator("#filtHint");
  await expect(hint).toContainText(/Ищем дальше, уже \d{3}/);
  const row = page.locator("#tree .n-2l").first();
  await expect(row.locator(".n-path")).toContainText("Домен");
  const before = Number(/\d+$/.exec(await hint.innerText())?.[0]);
  await page.locator("#tree").press("End");
  await page.getByRole("button", { name: "Искать дальше" }).click();
  await expect.poll(async () => Number(/\d+$/.exec(await hint.innerText())?.[0])).toBeGreaterThanOrEqual(before + 200);
  await row.click();
  await page.getByRole("combobox", { name: "Поиск" }).fill("вход 1");
  // Стенд просматривает всю систему частями, запрос за запросом: на медленной машине это долго
  await expect(hint).toContainText(/Найдено: \d+/, { timeout: 45_000 });
  await expect(page.locator("#tree .n-2l")).toHaveCount(0);
});

test("крестик в поиске оставляет найденный объект выделенным и на виду", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("combobox", { name: "Поиск" }).fill("коридор 1");
  const row = page.getByRole("treeitem", { name: "Коридор 1" }).first();
  await row.click();
  await expect(row).toHaveAttribute("aria-selected", "true");
  await page.locator(".gojump-clear").click();
  await expect(page.locator("#filtHint")).toHaveCount(0);
  await expect(row).toHaveAttribute("aria-selected", "true");
  await expect(row).toBeInViewport();
});

test("поиск находит и то, что спрятал отбор по состоянию", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Все статусы" }).click();
  await page.getByRole("menuitemradio", { name: "Нет сигнала" }).click();
  await page.getByRole("combobox", { name: "Поиск" }).fill("офис ангара");
  await expect(page.getByRole("option", { name: /Офис ангара/ }).first()).toBeVisible();
});

test("ушёл из раздела, пока идёт поиск: запросы прерваны, ошибки нет, по возвращении найденное на месте", async ({
  page,
  openApp,
}) => {
  await openApp();
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  const asked: string[] = [];
  const cut: string[] = [];
  const bySearch = /\/units\?.*\bq=/;
  page.on("requestfailed", (r) => bySearch.test(r.url()) && cut.push(r.url()));
  // Сервер молчит, пока человек не уйдёт
  await page.route(bySearch, (route) => void asked.push(route.request().url()));
  await page.getByRole("combobox", { name: "Поиск" }).fill("коридор");
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  // Не «строк дерева нет»: у «Прав» своё дерево, и пусто на экране только миг
  await expect(page.getByRole("tree", { name: "Права" })).toBeVisible();
  // Искали дерево, числа срезов и список под полем: прерваны все
  await expect.poll(() => asked.filter((url) => !cut.includes(url))).toEqual([]);
  await page.unroute(bySearch);
  await page.getByRole("tab", { name: "Оборудование", exact: true }).click();
  await expect(page.locator("#filtHint")).toContainText(/Найдено: \d+/);
  await expect(page.getByRole("treeitem", { name: "Коридор 1" }).first()).toBeVisible();
  await expect(page.getByText("Сервер не ответил")).toHaveCount(0);
});

test("нашлось больше, чем показывает список: заголовок называет, сколько нашлось и сколько показано", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("", "large");
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  // У камеры в имени то же слово, что у 300 папок
  const camera = `${stand.url}/units/30138294-0000-4000-8000-000000000000`;
  const { version } = (await (await fetch(camera)).json()) as { version: string };
  const headers = { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` };
  expect((await fetch(camera, { method: "PATCH", headers, body: '{"name":"Папка у входа"}' })).ok).toBe(true);
  // Не из «Оборудования»: там список ждёт, пока дерево просмотрит всю систему
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  const search = page.getByRole("combobox", { name: "Поиск" });
  const list = page.getByRole("listbox");
  await search.fill("папка");
  // Путей в одном запросе — не больше 200, а путь есть у каждой строки
  const folder = page.getByRole("option").filter({ hasText: /^Папка \d+/ });
  await expect(folder.first()).toContainText(/Домен 1 \/ Папка \d+/);
  await expect(folder.last()).toContainText(/Домен 1 \/ Папка \d+/);
  await expect(list).toContainText(/Не в дереве: 3\d\d · консоль показывает первые 40/);
  // Папки не вытесняют устройство
  await expect(page.getByRole("option").filter({ hasText: "Папка у входа" })).toHaveCount(1);
  // Устройства консоль читает не до конца: точного числа нет
  await search.fill("камера 0001");
  await expect(list).toContainText("Не в дереве: 20+ · консоль показывает первые 20");
  // Показано всё — только число
  await search.fill("камера 000187");
  await expect(list).toContainText("Не в дереве: 1");
  await expect(list).not.toContainText("консоль показывает");
});
