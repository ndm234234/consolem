import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 180: срез «Детекторы» без папок в дереве. Вид выбирает дерево, папку — фильтр списка; папка, открытая на
// другом срезе, остаётся в адресе и сужает список. Сколько детекторов в папке, считаем по серверу, а не по экрану
test.use({ ui: "new" });

const OFFICE = "40000001-0000-4000-8000-000000000000"; // «Офис на Тверской»: в нём «Главное здание», а в нём — ENTRY
const ENTRY = "40000003-0000-4000-8000-000000000000"; // «Входная группа»: подпапок нет
const GATE = "40000007-0000-4000-8000-000000000000"; // «КПП»: камеры есть, детекторов нет
const CAMERA = "30000013-0000-4000-8000-000000000000"; // «Главный вход»
const at = (node: string, slice: "all" | "det") => `#node=${node}&tab=gen&slice=${slice}&group=folder`;

interface Unit {
  uid: string;
  name: string;
  parentId: string | null;
  folders?: string[];
  properties: Record<string, unknown>;
  status?: { link?: string } | null;
}
async function units(url: string, profile: string): Promise<Unit[]> {
  const out: Unit[] = [];
  let next = "";
  do {
    const res = await fetch(`${url}/units?implements=${profile}&limit=200${next && `&cursor=${next}`}`);
    const { items, nextCursor } = (await res.json()) as { items: Unit[]; nextCursor?: string | null };
    out.push(...items);
    next = encodeURIComponent(nextCursor ?? "");
  } while (next);
  return out;
}
/** Камеры папки вместе с подпапками и их детекторы. */
async function inside(url: string, folder: string) {
  const [folders, cameras, detectors] = await Promise.all(
    ["core.folder/1", "vms.camera/1", "vms.detector/1"].map((p) => units(url, p)),
  );
  const own = new Set([folder]);
  for (let size = 0; size < own.size;) {
    size = own.size;
    for (const f of folders ?? []) if (own.has(f.parentId ?? "")) own.add(f.uid);
  }
  const here = (cameras ?? []).filter((c) => c.folders?.some((f) => own.has(f)));
  const uids = new Set(here.map((c) => c.uid));
  return { cameras: here, detectors: (detectors ?? []).filter((d) => uids.has(d.parentId ?? "")) };
}
const isMotion = (d: Unit) => d.properties["detectorKind"] === "motion";

const main = (page: Page) => page.locator("main");
const title = (page: Page) => main(page).getByRole("heading", { level: 1 });
/** Шапка страницы «Оборудования»: заголовка первого уровня у неё нет. */
const head = (page: Page) => main(page).locator(".hd");
const slice = (page: Page, name: "Оборудование" | "Детекторы") =>
  page
    .locator("#aside")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
const kindRows = (page: Page) => page.locator("#tree [role=treeitem][aria-level='1']");
const kindRow = (page: Page, name: string) => kindRows(page).filter({ has: page.getByText(name, { exact: true }) });
/** Строка вида: имя, а не стрелка и не флажок. */
const pickKind = (page: Page, name: string) => kindRow(page, name).locator(".nm").click();
/** Строка свёрнутого фильтра над списком */
const line = (page: Page) => main(page).locator(".flt-sum");
const reset = (page: Page) => line(page).getByRole("button", { name: "Сбросить фильтр" }).click();
const funnel = (scope: Locator) => scope.getByRole("button", { name: /^Фильтр списка/ }).click();
const find = (page: Page) => page.getByPlaceholder("Имя, вид, камера или модель…");
const rows = (page: Page) => page.locator("tr.dl-r:not(.dl-sr)");
const columns = (page: Page) => main(page).locator("thead .gtbl-th-txt");
const AUTO = /flt-sum-auto/;
const FLASH = /flt-sum-flash/;

const add = (page: Page) => main(page).getByRole("button", { name: "Добавить детекторы" }).click();
const wizard = (page: Page) => page.getByRole("dialog", { name: "Добавить детекторы" });
const fold = (page: Page) =>
  wizard(page)
    .getByRole("button", { name: /^Закрыть/ })
    .click();
const dock = (page: Page) => page.locator(".dc-dock");
const radio = (page: Page, name: string) =>
  wizard(page)
    .locator(
      `xpath=.//*[contains(concat(' ', normalize-space(@class), ' '), ' cp-det ')]` +
        `[.//*[contains(@class, 'cp-det-nm')][normalize-space(text()[1]) = '${name}']]`,
    )
    .getByRole("radio");
/** «На каких камерах»: второй шаг мастера. */
const toCameras = async (page: Page) => {
  await wizard(page).getByRole("button", { name: "Далее" }).click();
  await expect(wizard(page).locator(".cp-row").first()).toBeVisible();
};

test("папка с «Оборудования» сужает список: строка вспыхивает при каждом переходе и остаётся выделенной", async ({
  page,
  openApp,
  stand,
}) => {
  const { detectors } = await inside(stand.url, ENTRY);
  await openApp(at(ENTRY, "all"));
  await expect(head(page)).toContainText("Входная группа");
  for (const first of [true, false]) {
    await slice(page, "Детекторы");
    await expect(line(page)).toHaveText(
      new RegExp(`^Показано ${String(detectors.length)} из \\d+: открытая папка «Входная группа»`),
    );
    await expect(line(page)).toHaveClass(FLASH);
    await expect(line(page)).toHaveRole("status");
    if (first) await expect(line(page)).not.toHaveClass(FLASH);
    await expect(line(page)).toHaveClass(AUTO);
    // Дерево — только виды: ни папок, ни домена
    await expect(kindRow(page, "Все виды")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#tree .fld")).toHaveCount(0);
    await expect(page.locator("#aside").getByRole("button", { name: /^Папки/ })).toBeDisabled();
    // Та же папка на другом срезе
    await slice(page, "Оборудование");
    await expect(head(page)).toContainText("Входная группа");
  }
});

test("вид меняет только вид; «Сбросить фильтр» снимает папку, вид и слова остаются; «Назад» возвращает папку", async ({
  page,
  openApp,
  stand,
}) => {
  const own = (await inside(stand.url, ENTRY)).detectors.filter(isMotion).length;
  const motion = (await units(stand.url, "vms.detector/1")).filter(isMotion).length;
  await openApp(at(ENTRY, "det"));
  await expect(page.getByRole("tree")).toHaveAttribute("aria-busy", "false");
  await expect(line(page)).toHaveClass(AUTO);
  await pickKind(page, "Движение");
  await expect(title(page)).toHaveText("Детекторы · Движение");
  await expect(line(page)).toContainText(
    `Показано ${String(own)} из ${String(motion)}: открытая папка «Входная группа»`,
  );
  await expect(line(page)).toHaveClass(AUTO);
  await expect(rows(page)).toHaveCount(own);
  // «Парковка» — камера другой папки: без сброса её детекторов в списке нет
  await find(page).fill("Парковка");
  await expect(line(page)).toContainText(`Показано 0 из ${String(motion)}`);
  await reset(page);
  await expect(line(page)).toHaveCount(0);
  await expect(title(page)).toHaveText("Детекторы · Движение");
  await expect(find(page)).toHaveValue("Парковка");
  await expect(rows(page)).toHaveCount(motion - own);
  await find(page).fill("");
  await expect(rows(page)).toHaveCount(motion);
  await page.goBack();
  await expect(line(page)).toContainText("открытая папка «Входная группа»");
  await expect(rows(page)).toHaveCount(own);
});

test("фильтр изменил человек — строка обычная; папку из поля откроет и «Оборудование»", async ({
  page,
  openApp,
  stand,
}) => {
  const lost = (await inside(stand.url, ENTRY)).detectors.filter((d) => d.status?.link === "offline").length;
  await openApp(at(ENTRY, "det"));
  await expect(line(page)).toHaveClass(AUTO);
  await funnel(main(page));
  await page.getByRole("button", { name: /^Нет сигнала/ }).click();
  await funnel(main(page));
  await expect(line(page)).toHaveText(
    new RegExp(`^Показано ${String(lost)} из \\d+: папка «Входная группа» · Нет сигнала`),
  );
  await expect(line(page)).not.toHaveClass(AUTO);
  await funnel(main(page));
  await main(page).getByRole("combobox", { name: "папки" }).fill("Офис на Тв");
  await page.getByRole("option", { name: /^Офис на Тверской/ }).click();
  await funnel(main(page));
  await expect(line(page)).toContainText("папка «Офис на Тверской» с подпапками · Нет сигнала");
  await expect(line(page)).not.toHaveClass(AUTO);
  await slice(page, "Оборудование");
  await expect(head(page)).toContainText("Офис на Тверской");
  // Вернулись переходом: папку снова принёс адрес
  await slice(page, "Детекторы");
  await expect(line(page)).toContainText("открытая папка «Офис на Тверской» с подпапками · Нет сигнала");
  await expect(line(page)).toHaveClass(AUTO);
});

test("вернулись из той же папки — список прежний; пришли из другой — вид, поиск, фильтр и страница сброшены", async ({
  page,
  openApp,
}) => {
  await openApp(at(ENTRY, "all"));
  await slice(page, "Детекторы");
  await main(page).getByRole("button", { name: "2", exact: true }).click();
  await expect(main(page).getByText(/^Показано: 11–20 из/)).toBeVisible();
  await slice(page, "Оборудование");
  await slice(page, "Детекторы");
  await expect(main(page).getByText(/^Показано: 11–20 из/)).toBeVisible();
  // Другой вид — с первой страницы
  await pickKind(page, "Движение");
  await expect(main(page).getByText(/^Показано: 1–/)).toBeVisible();
  await find(page).fill("Детектор");
  await funnel(main(page));
  await page.getByRole("button", { name: /^Нет сигнала/ }).click();
  await slice(page, "Оборудование");
  await slice(page, "Детекторы");
  await expect(title(page)).toHaveText("Детекторы · Движение");
  await expect(find(page)).toHaveValue("Детектор");
  await expect(line(page)).toContainText("Нет сигнала");

  await slice(page, "Оборудование");
  await page.getByRole("treeitem", { name: "Инвентаризация" }).first().locator(".nm").click();
  await expect(head(page)).toContainText("Инвентаризация");
  await slice(page, "Детекторы");
  await expect(title(page)).toHaveText("Детекторы");
  await expect(find(page)).toHaveValue("");
  await expect(line(page)).toHaveText(/: открытая папка «Инвентаризация»Сбросить фильтр$/);
  await expect(main(page).getByText(/^Показано: 1–10 из/)).toBeVisible();
});

test("вид без строк под фильтром бледный и остаётся в дереве; пустой список называет причину", async ({
  page,
  openApp,
}) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openApp(at(ENTRY, "det"));
  await expect(line(page)).toBeVisible();
  const PALE = /n-slice-empty/;
  await expect(kindRow(page, "Движение")).not.toHaveClass(PALE);
  await expect(kindRow(page, "Внешний распознаватель")).toHaveClass(PALE);
  const kinds = await kindRows(page).count();
  await pickKind(page, "Внешний распознаватель");
  await expect(main(page).getByRole("cell")).toHaveText(
    "В папке «Входная группа» нет детекторов вида «Внешний распознаватель»",
  );
  await reset(page);
  await expect(rows(page)).not.toHaveCount(0);
  await expect(page.locator("#tree .n-slice-empty")).toHaveCount(0);
  await expect(kindRows(page)).toHaveCount(kinds);
  // Поиск — тоже отбор списка
  await find(page).fill("Парковка");
  await expect(kindRow(page, "Внешний распознаватель")).toHaveClass(PALE);
  await expect(kindRow(page, "Движение")).not.toHaveClass(PALE);

  await openApp(`?again${at(GATE, "det")}`);
  await expect(main(page).getByRole("cell")).toHaveText("В папке «КПП» нет детекторов");
  await expect(line(page)).toHaveText(/^Показано 0 из \d+: открытая папка «КПП»/);
});

test("мастер берёт вид и папку списка; нетронутый не оставляет черновика, другой папке и другому виду — вопрос", async ({
  page,
  openApp,
  stand,
}) => {
  const { cameras, detectors } = await inside(stand.url, ENTRY);
  await openApp(at(ENTRY, "det"));
  await pickKind(page, "Детектор драки");
  await add(page);
  await expect(radio(page, "Детектор драки")).toBeChecked();
  await toCameras(page);
  const list = wizard(page).locator(".cp-row");
  await expect(list).toHaveCount(cameras.length);
  await expect(wizard(page).locator(".flt-sum")).toHaveText(
    new RegExp(`^Показано ${String(cameras.length)} из \\d+: открытая папка «Входная группа»`),
  );
  await expect(wizard(page).locator(".cp-row input:checked")).toHaveCount(0);
  // Где такого детектора ещё нет
  const fights = new Set(detectors.filter((d) => d.properties["analyticsKind"] === "fight").map((d) => d.parentId));
  await funnel(wizard(page));
  await wizard(page)
    .getByRole("button", { name: /^ещё нет/ })
    .click();
  await expect(list).toHaveCount(cameras.filter((c) => !fights.has(c.uid)).length);
  await fold(page);
  await expect(dock(page)).toHaveCount(0);

  // Отметили камеру — работа есть: строка внизу ждёт, и та же кнопка её продолжает
  await add(page);
  await toCameras(page);
  await list.locator("input:enabled").first().check();
  await fold(page);
  await expect(dock(page)).toBeVisible();
  await main(page).getByRole("button", { name: "Продолжить создание" }).click();
  await expect(wizard(page).locator(".cp-row input:checked")).toHaveCount(1);
  await fold(page);

  // Другой вид: сначала вопрос. Esc ничего не меняет
  await pickKind(page, "Движение");
  await add(page);
  const ask = page.getByRole("dialog", { name: "Есть незаконченный мастер" });
  await expect(ask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await expect(dock(page)).toBeVisible();
  await add(page);
  await ask.getByRole("button", { name: "Начать заново" }).click();
  await expect(radio(page, "Движение")).toBeChecked();
  await toCameras(page);
  await expect(wizard(page).locator(".cp-row input:checked")).toHaveCount(0);
});

test("карточка детектора: «К списку детекторов» — тот же вид, папка и страница; с камеры — прежняя ссылка", async ({
  page,
  openApp,
}) => {
  await openApp(at(ENTRY, "det"));
  await main(page).getByRole("button", { name: "3", exact: true }).click();
  await expect(main(page).getByText(/^Показано: 21–30 из/)).toBeVisible();
  await rows(page).first().locator(".dl-link").first().click();
  await main(page).getByRole("button", { name: "К списку детекторов" }).click();
  await expect(main(page).getByText(/^Показано: 21–30 из/)).toBeVisible();
  await pickKind(page, "Движение");
  await rows(page)
    .first()
    .getByRole("button", { name: /^Детектор/ })
    .click();
  await main(page).getByRole("button", { name: "К списку детекторов" }).click();
  await expect(title(page)).toHaveText("Детекторы · Движение");
  await expect(line(page)).toContainText("открытая папка «Входная группа»");

  await openApp(`?again#node=${CAMERA}&tab=det`);
  await main(page).getByRole("link", { name: "Детектор 10" }).click();
  await expect(main(page).getByRole("button", { name: "Детекторы камеры «Главный вход»" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "К списку детекторов" })).toHaveCount(0);
});

test("столбцы: вид выбран — вместо вида папка; узкий список — три столбца, остальное второй строкой", async ({
  page,
  openApp,
}) => {
  await openApp(at(OFFICE, "det"));
  await expect(columns(page)).toHaveText(["Имя", "Вид", "Камера", "Размещение", "Зона", "Состояние"]);
  await pickKind(page, "Движение");
  // «Зона» уходит первой: иначе имена камеры и детектора обрезаны
  await expect(columns(page)).toHaveText(["Камера", "Папка", "Имя", "Размещение", "Состояние"]);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(columns(page)).toHaveText(["Камера", "Имя", "Состояние"]);
  await expect(rows(page).first().locator(".dl-2")).toContainText("Входная группа");
  await pickKind(page, "Все виды");
  await expect(columns(page)).toHaveText(["Имя", "Вид", "Состояние"]);
  await expect(rows(page).first().locator(".dl-2")).toHaveText("Главный вход");
  const wide = await page.evaluate<boolean>(
    "(() => { const el = document.querySelector('main .gtbl-cams-wrap'); return el.scrollWidth > el.clientWidth; })()",
  );
  expect(wide).toBe(false);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await pickKind(page, "Движение");
  await expect(columns(page)).toHaveText(["Камера", "Папка", "Имя", "Размещение", "Зона", "Состояние"]);
});
