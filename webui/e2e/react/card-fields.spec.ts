import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Ошибки полей карточки, которые нашёл сценарий Ц-4 (docs/tests-reorg.md, 10.6, таблица «Где (Ц-4)»)
test.use({ ui: "new" });

const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const TRACKER = "30000027-0001-4000-8000-000000000000";
const RETALIX = id(30000082);
const RETALIX_FOLDER = id(40000005);
const RECORDER = id(30000046);
const TEXT_CHANNEL = id(30000337);
const CONTROLLER = id(30000290);
const ACS = id(30000083);
const CAMERA = id(30000121);

interface Unit {
  uid: string;
  kind: string;
  name: string;
  domainId: string;
  folders?: string[];
  properties: Record<string, unknown>;
}
const get = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const main = (page: Page) => page.getByRole("main");
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план \([1-9]/ });
async function allParams(page: Page) {
  await main(page).getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await expect(page.getByText("Вернуться к настройке")).toBeVisible();
  // У камеры поля разложены по вкладкам, у остальных вкладка одна
  await main(page).getByRole("button", { name: "Основные", exact: true }).click();
}
async function applyPlan(page: Page) {
  await plan(page).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
}

test("нейрофильтр без файла: карточка отмечает список файла, план отказывает словами", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${TRACKER}`);
  const file = main(page).getByLabel("Файл нейрофильтра");
  await main(page).getByRole("switch", { name: "Отсеивать лишние объекты нейросетью" }).click();
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(main(page).getByRole("alert")).toHaveText(
    "Выбрать файл нейрофильтра. Без файла нейрофильтр не работает.",
  );
  await plan(page).click();
  const refused = page.getByRole("dialog").getByRole("alert");
  await expect(refused).toContainText("Файл нейрофильтра: обязательно");
  await expect(refused).not.toContainText("VALIDATION_FAILED");
  await refused.getByRole("button").click();
  await expect(file).toBeFocused();
  // Файл выбран — отметки нет, план применяется
  await file.selectOption({ index: 1 });
  await expect(file).not.toHaveAttribute("aria-invalid");
  const picked = await file.inputValue();
  await applyPlan(page);
  await expect
    .poll(async () => (await get<Unit>(`${stand.url}/units/${TRACKER}`)).properties["neuralFilter"])
    .toMatchObject({ enabled: true, file: picked });
});

test("источник событий домена ложится в папку, а папку, где он уже лежит, список не предлагает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${RETALIX}`);
  const list = main(page).getByRole("combobox", { name: "Добавить в папку" });
  await expect(list.locator(`option[value="${RETALIX_FOLDER}"]`)).toHaveCount(0);
  const next = (await list.locator("option").nth(1).getAttribute("value")) ?? "";
  await list.selectOption(next);
  await expect(list.locator(`option[value="${next}"]`)).toHaveCount(0);
  await applyPlan(page);
  await expect
    .poll(async () => (await get<Unit>(`${stand.url}/units/${RETALIX}`)).folders)
    .toEqual([RETALIX_FOLDER, next]);
});

test("источник событий под IP-сервером: папок нет ни в карточке, ни в меню", async ({ page, openApp }) => {
  await openApp(`#node=${TEXT_CHANNEL}`);
  await expect(main(page).getByLabel("Имя", { exact: true })).toHaveValue("Текстовый канал 1");
  await expect(main(page).getByRole("combobox", { name: "Добавить в папку" })).toHaveCount(0);
  await page.getByRole("treeitem", { name: /Текстовый канал 1/ }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Переименовать" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /папку/ })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: /Вырезать/ })).toHaveCount(0);
});

test("регистратор: его папку список предлагает, пока в ней не все его камеры", async ({ page, openApp, stand }) => {
  const { items } = await get<{ items: Unit[] }>(`${stand.url}/units?kind=camera&parentId=${RECORDER}&limit=200`);
  const { folders = [] } = await get<Unit>(`${stand.url}/units/${RECORDER}`);
  const [own = ""] = folders;
  expect(items.some((c) => !c.folders?.includes(own))).toBe(true);
  await openApp(`#node=${RECORDER}`);
  const list = main(page).getByRole("combobox", { name: "Добавить в папку" });
  await expect(list.locator(`option[value="${own}"]`)).toHaveCount(1);
});

for (const { fixture, shown, does } of [
  { fixture: "one-domain", shown: 0, does: "не объявляет — переключателя нет" },
  { fixture: "demo", shown: 1, does: "объявляет — переключатель есть" },
])
  test(`«Все параметры» хранилища: система шифрование ${does}`, async ({ page, openApp, stand }) => {
    await openApp("", fixture);
    const { items } = await get<{ items: Unit[] }>(`${stand.url}/units?kind=archive.local&limit=1`);
    await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${items[0]?.uid ?? ""}`);
    await allParams(page);
    await expect(main(page).getByLabel("Имя", { exact: true })).toHaveValue(items[0]?.name ?? "");
    await expect(main(page).getByRole("switch", { name: "Шифрование" })).toHaveCount(shown);
  });

test("«Все параметры» камеры: «По запросу» — только у репликации из другого архива", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}`);
  await allParams(page);
  const demand = main(page).getByRole("switch", { name: "По запросу" });
  const mode = main(page).getByLabel("Когда писать");
  await expect(mode).toHaveValue("always");
  await expect(demand).toHaveCount(0);
  await mode.selectOption("replica");
  await expect(demand).toHaveCount(0);
  await main(page).getByLabel("Откуда забирать").selectOption({ index: 1 });
  await expect(demand).toBeVisible();
});

test("«Все параметры» камеры: расписание записи выбирают по имени", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}`);
  await allParams(page);
  await main(page).getByLabel("Когда писать").selectOption("sched");
  await main(page).getByRole("combobox", { name: "Расписание записи" }).selectOption({ label: "Рабочие дни" });
  await applyPlan(page);
  await expect
    .poll(async () => (await get<Unit>(`${stand.url}/units/${CAMERA}`)).properties)
    .toMatchObject({ recordMode: "sched", recordScheduleId: "f0000001-0001-4000-8000-000000000000" });
});

test("«Все параметры»: пустое число показывает значение по умолчанию, стёртое не мешает набрать своё", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}`);
  await allParams(page);
  const address = main(page).getByRole("spinbutton", { name: /^Адрес(\s?изменено)?$/ });
  await expect(address).toHaveValue("1");
  await expect(plan(page)).toHaveCount(0);
  await address.fill("");
  await expect(address).toHaveValue("");
  await address.pressSequentially("7");
  await expect(address).toHaveValue("7");
  await plan(page).click();
  await expect(page.getByRole("dialog").getByRole("row", { name: /Адрес/ })).toContainText(/1.*7/);
});

test("«Все параметры»: стёртое число — обязательное остаётся пустым, а с умолчанием на сервере правки не даёт", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const { items } = await get<{ items: Unit[] }>(`${stand.url}/units?kind=server&limit=200`);
  const server = items.find((u) => u.properties["portRangeSize"] === 10);
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${server?.uid ?? ""}`);
  await allParams(page);
  // На сервере само умолчание: стёрли — действует то же, менять нечего
  const range = main(page).getByRole("spinbutton", { name: /^Размер диапазона портов/ });
  await expect(range).toHaveValue("10");
  await range.fill("");
  await range.blur();
  await expect(range).toHaveValue("10");
  await expect(plan(page)).toHaveCount(0);
  // Порт обязателен: умолчание вместо пустого поля спорило бы с отказом сервера
  const port = main(page).getByRole("spinbutton", { name: /^Порт(\s?[*]|\s?изменено)*$/ });
  await expect(port).not.toHaveValue("");
  await port.fill("");
  await port.blur();
  await expect(port).toHaveValue("");
  await expect(plan(page)).toHaveCount(1);
});

test("карточка контроллера СКУД: новый адрес в плане назван, как в карточке, и уходит на сервер", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CONTROLLER}`);
  await main(page).getByLabel("Адрес", { exact: true }).fill("ctrl/7");
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Адрес", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Путь", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect
    .poll(async () => (await get<Unit>(`${stand.url}/units/${CONTROLLER}`)).properties["path"])
    .toBe("ctrl/7");
});

test("«Все параметры» СКУД: у контроллера правится адрес, но не подключение, у системы — наоборот", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CONTROLLER}`);
  await allParams(page);
  for (const name of ["IP", "Порт", "Производитель"])
    await expect(main(page).getByLabel(name, { exact: true })).toBeDisabled();
  await main(page).getByLabel("Путь", { exact: true }).fill("ctrl/7");
  await applyPlan(page);
  await expect
    .poll(async () => (await get<Unit>(`${stand.url}/units/${CONTROLLER}`)).properties["path"])
    .toBe("ctrl/7");
  // Режим «Все параметры» остаётся и у следующего объекта вида
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${ACS}`);
  await expect(main(page).getByLabel("Имя", { exact: true })).toHaveValue("Эмулятор СКУД");
  await expect(main(page).getByLabel("Путь", { exact: true })).toBeDisabled();
  await expect(main(page).getByLabel("IP", { exact: true })).toBeEnabled();
});

test("«Все параметры» источника событий: поля подписаны словами", async ({ page, openApp }) => {
  await openApp(`#node=${RETALIX}`);
  await allParams(page);
  for (const name of [/^Скорость/, "COM-порт", "Чётность", "Файл парсера"])
    await expect(main(page).getByLabel(name).first()).toBeVisible();
  await expect(main(page).getByLabel("Чётность")).toContainText("Нечётная");
  await expect(main(page).getByText(/^(baudRate|comPort|parity|parserFile|words|udpMaxPacket)$/)).toHaveCount(0);
});
