import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Поля окна детектора из схемы вида (правки Максима 2026-12-14, прототипы 157 и 158; старая tests/ui-detektor-polya.js:
// C18, CX2, F205, F386, F144): живость и атрибуты лица, фильтр повторов, страны номеров, нейросеть и нейрофильтр,
// сканирующее окно, «Режим» мета-детектора, вкладка «Автоматизация» только у детектора с событиями
const FACE = "30000013-0072-4000-8000-000000000002"; // лица (faceVA)
const LPR = "30000013-0073-4000-8000-000000000002"; // номера
const NEURAL = "30000027-0002-4000-8000-000000000000"; // нейросетевой трекер
const TRACKER = "30000027-0001-4000-8000-000000000000"; // трекер объектов
const POSE = "30000013-0080-4000-8000-000000000002"; // детектор поз
const STOPPED = "30000013-0083-4000-8000-000000000002"; // остановившийся объект
const META = "30000044-0072-4000-8000-000000000001"; // мета-детектор
const FIRE = "30000038-0085-4000-8000-000000000001"; // дым и огонь
const MOTION = "30000016-0000-4000-8000-000000000000"; // движение
const MODELS = "/opt/AxxonSoft/AxxonOne/Models/";

const propsOf = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units/${uid}`)).json()) as { properties: Record<string, unknown> }).properties;
const main = (page: Page) => page.locator("main");
/** Раздел окна по заголовку. */
const sec = (page: Page, title: string): Locator =>
  main(page)
    .locator("section.dw-sec")
    .filter({ has: page.locator("h4", { hasText: new RegExp(`^${title}$`) }) });
/** «Показать план» → текст таблицы → «Применить»; ждать, пока окно плана закроется. */
async function apply(page: Page): Promise<string> {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const table = page.locator("table.bk-table").last();
  await expect(table).toBeVisible();
  const text = (await table.textContent()) ?? "";
  await page.getByRole("button", { name: /^Применить \(/ }).click();
  await expect(table).toBeHidden();
  return text;
}
/** Вкладки столбца настроек детектора. */
const tabs = (page: Page) => main(page).locator(".dw-ptabs [role=tab]");

test("лица: живость, атрибуты и фильтр повторов; стран нет", async ({ page, openApp, stand }) => {
  test.setTimeout(60_000);
  await openApp(`#node=${FACE}`);
  await expect(sec(page, "Живость лица")).toBeVisible({ timeout: 15_000 });
  await expect(sec(page, "Атрибуты лица")).toBeVisible();
  await expect(sec(page, "Фильтр повторов")).toBeVisible();
  await expect(sec(page, "Страны номеров")).toHaveCount(0);
  // Порог живости — только при выбранном алгоритме
  await expect(sec(page, "Живость лица").getByText("Порог живости, %")).toHaveCount(0);
  await sec(page, "Живость лица").locator("select").selectOption("photo1");
  await expect(sec(page, "Живость лица").getByText("Порог живости, %")).toBeVisible();
  const plan = await apply(page);
  expect(plan).toContain("Живость лица: алгоритм");
  await expect
    .poll(async () => ((await propsOf(stand.url, FACE))["liveness"] as { algorithm?: string } | undefined)?.algorithm)
    .toBe("photo1");
  // Фильтр повторов: переключатель назван по действию
  await sec(page, "Фильтр повторов").getByRole("switch", { name: "Не повторять событие" }).click();
  const plan2 = await apply(page);
  expect(plan2).toContain("Фильтр повторов");
  await expect
    .poll(async () => ((await propsOf(stand.url, FACE))["repeatFilter"] as { enabled?: boolean } | undefined)?.enabled)
    .toBe(true);
});

test("номера: страны с поиском, порядок строк не меняется от галочки", async ({ page, openApp, stand }) => {
  test.setTimeout(60_000);
  await openApp(`#node=${LPR}`);
  const box = sec(page, "Страны номеров");
  await expect(box).toBeVisible({ timeout: 15_000 });
  await expect(sec(page, "Признаки автомобиля")).toBeVisible();
  await expect(sec(page, "Фильтр повторов")).toBeVisible();
  await expect(sec(page, "Живость лица")).toHaveCount(0);
  await expect(box).toContainText("Выбрано: 0 · все страны");
  const codes = () => box.locator(".dfx-c small").allTextContents();
  const before = await codes();
  // Устаревших кодов и не стран в списке нет
  for (const c of ["DD", "YU", "SU", "EU"]) expect(before).not.toContain(c);
  const row = (code: string) => box.locator(".dfx-c").filter({ has: page.locator("small", { hasText: code }) });
  await row("DE").locator("input").check();
  await row("RU").locator("input").check();
  // Число «Выбрано» старая после щелчка не пишет (раздел 10 плана): считаем галочки
  await expect(box.locator(".dfx-c input:checked")).toHaveCount(2);
  expect(await codes()).toEqual(before);
  const plan = await apply(page);
  expect(plan).toContain("Страны номеров");
  await expect
    .poll(async () => [...(((await propsOf(stand.url, LPR))["countries"] as string[] | undefined) ?? [])].sort())
    .toEqual(["DE", "RU"]);
  expect(await codes()).toEqual(before);
  await box.getByRole("textbox", { name: "Найти страну или код" }).fill("герман");
  await expect(row("DE")).toBeVisible();
  expect((await codes()).length).toBeLessThan(5);
});

test("нейросеть и нейрофильтр: у каких видов есть; файл и процессор с сервера; фильтр без файла", async ({
  page,
  openApp,
  stand,
}) => {
  test.setTimeout(90_000);
  const table: [string, boolean, boolean][] = [
    [NEURAL, true, true],
    [POSE, true, true],
    [STOPPED, true, false],
    [TRACKER, false, true],
  ];
  for (const [uid, net, filter] of table) {
    // Только новый адрес после «#» страницу не перезагружает
    await page.goto("about:blank");
    await openApp(`#node=${uid}`);
    await expect(main(page).locator("section.dw-sec").first()).toBeVisible({ timeout: 15_000 });
    await expect(sec(page, "Нейросеть"), uid).toHaveCount(net ? 1 : 0);
    await expect(sec(page, "Нейрофильтр"), uid).toHaveCount(filter ? 1 : 0);
  }
  // У детектора поз нет выбора «Что ищет нейросеть»
  await page.goto("about:blank");
  await openApp(`#node=${POSE}`);
  await expect(sec(page, "Нейросеть")).toBeVisible({ timeout: 15_000 });
  await expect(sec(page, "Нейросеть").getByText("Что ищет нейросеть")).toHaveCount(0);
  // Нейросетевой трекер: файл из списка сервера, процессор GPU
  await page.goto("about:blank");
  await openApp(`#node=${NEURAL}`);
  const nn = sec(page, "Нейросеть");
  await expect(nn.getByText("Что ищет нейросеть")).toBeVisible({ timeout: 15_000 });
  await expect(nn).toContainText("Сервер нашёл файлов: 6 в папке /opt/AxxonSoft/AxxonOne/Models.");
  await nn.locator("select.nn-sel").selectOption(`${MODELS}vehicle_v2.ann`);
  const proc = nn
    .locator(".dw-f")
    .filter({ has: page.locator("label", { hasText: /^Процессор$/ }) })
    .locator("select");
  await proc.selectOption("gpu");
  const plan = await apply(page);
  expect(plan).toContain("Файл нейросети");
  expect(plan).toContain("Процессор нейросети");
  await expect
    .poll(async () => (await propsOf(stand.url, NEURAL))["neuralNet"])
    .toMatchObject({ file: `${MODELS}vehicle_v2.ann`, processor: "gpu" });
  // Нейрофильтр без файла — консоль просит файл; с файлом — уходит на сервер
  const nf = sec(page, "Нейрофильтр");
  await nf.getByRole("switch", { name: "Отсеивать лишние объекты нейросетью" }).click();
  await nf.locator("select.nn-sel").selectOption(`${MODELS}neurofilter_lite.ann`);
  await apply(page);
  await expect
    .poll(async () => (await propsOf(stand.url, NEURAL))["neuralFilter"])
    .toMatchObject({ enabled: true, file: `${MODELS}neurofilter_lite.ann` });
});

test("сканирующее окно: окна на кадре, шаг больше окна не пускает, выключение снимает окно", async ({
  page,
  openApp,
  stand,
}) => {
  test.setTimeout(60_000);
  await openApp(`#node=${NEURAL}`);
  const box = sec(page, "Сканирующее окно");
  await expect(box).toBeVisible({ timeout: 15_000 });
  await box.getByRole("switch", { name: "Смотреть кадр по частям" }).click();
  await expect(box).toContainText("Окон на кадре: 4");
  await expect(box).toContainText("Поток «Основной», 1920 × 1080");
  await box.getByRole("button", { name: "6 окон" }).click();
  await expect(box).toContainText("Окон на кадре: 6");
  const width = Number(await box.getByRole("spinbutton", { name: "Ширина" }).inputValue());
  await box.getByRole("spinbutton", { name: "По ширине" }).fill(String(width + 100));
  await expect(box).toContainText("Шаг по ширине не больше ширины окна.");
  await box.getByRole("spinbutton", { name: "По ширине" }).fill("");
  await expect(box).not.toContainText("Шаг по ширине не больше ширины окна.");
  const plan = await apply(page);
  expect(plan).toMatch(/Сканирующее окно.*окон на кадре: 6/);
  await expect.poll(async () => (await propsOf(stand.url, NEURAL))["scanWindow"]).toMatchObject({ width });
  await box.getByRole("switch", { name: "Смотреть кадр по частям" }).click();
  await apply(page);
  await expect.poll(async () => (await propsOf(stand.url, NEURAL))["scanWindow"] ?? null).toBeNull();
});

test("дым и огонь: вместо сканирующего окна — поиск мелких объектов; число, затем переключатель", async ({
  page,
  openApp,
  stand,
}) => {
  test.setTimeout(60_000);
  await openApp(`#node=${FIRE}`);
  await expect(main(page).locator("section.dw-sec").first()).toBeVisible({ timeout: 15_000 });
  await expect(sec(page, "Сканирующее окно")).toHaveCount(0);
  const small = main(page).getByRole("switch", { name: "Искать мелкие объекты по частям кадра" });
  await expect(small).toBeVisible();
  // Щелчок по переключателю сразу после ввода числа не теряется: обе правки в плане
  const num = main(page).getByRole("spinbutton").first();
  const was = Number(await num.inputValue());
  await num.fill(String(was + 1));
  const on = await small.getAttribute("aria-checked");
  await small.click();
  await expect(small).toHaveAttribute("aria-checked", on === "true" ? "false" : "true");
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 2 изменения");
  await apply(page);
  await expect.poll(async () => (await propsOf(stand.url, FIRE))["scanMode"]).toBe(on !== "true");
});

test("мета-детектор: «Режим» — устройство сервера", async ({ page, openApp, stand }) => {
  test.setTimeout(60_000);
  await openApp(`#node=${META}`);
  const mode = sec(page, "Режим");
  await expect(mode).toBeVisible({ timeout: 15_000 });
  const select = mode.locator("select");
  const before = await select.inputValue();
  const options = await select.locator("option:not([disabled])").all();
  const values = await Promise.all(options.map((o) => o.getAttribute("value")));
  const other = values.find((v) => v !== null && v !== before) ?? "";
  expect(other).not.toBe("");
  await select.selectOption(other);
  const plan = await apply(page);
  expect(plan).toContain("Режим");
  await expect.poll(async () => (await propsOf(stand.url, META))["processor"]).toBe(other);
  await expect(sec(page, "Режим")).toBeVisible();
});

test("«Автоматизация» — только у детектора со своими событиями", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await expect(tabs(page).first()).toBeVisible({ timeout: 15_000 });
  await expect(tabs(page).filter({ hasText: "Автоматизация" })).toHaveCount(0);
  await page.goto("about:blank");
  await openApp(`#node=${NEURAL}`);
  await expect(tabs(page).filter({ hasText: "Автоматизация" })).toHaveCount(1, { timeout: 15_000 });
  await page.goto("about:blank");
  await openApp(`#node=${MOTION}`);
  await expect(tabs(page).filter({ hasText: "Автоматизация" })).toHaveCount(1, { timeout: 15_000 });
});

test("«Лента сработок» и «Сработки до и после новых настроек» — по журналу сервера и потоку", async ({
  page,
  openApp,
  stand,
  ui,
}) => {
  test.setTimeout(60_000);
  const fire = () =>
    fetch(`${stand.url}/test/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "unit.event", deviceId: NEURAL, eventId: "det.triggered" }),
    });
  await openApp(`#node=${NEURAL}`);
  // В новой консоли вкладок нет: один блок «Сработки на камере» (прототип 162, docs/react-decisions.md)
  if (ui === "new") {
    const live = page.getByRole("region", { name: "Сработки на камере" });
    await expect(live).toContainText("Текущие настройки", { timeout: 15_000 });
    const frames = live.locator("[data-fires]");
    const had = Number(await frames.getAttribute("data-fires"));
    expect((await fire()).status).toBe(200);
    await expect(frames).toHaveAttribute("data-fires", String(had + 1));
    await expect(live).toContainText("Заглушка: картинку кадра рисует консоль. Время и вид сработки — с сервера.");
    // Сработка до «Применить» — секундой раньше: журнал сервера точен до секунды
    await page.waitForTimeout(2100);
    await sec(page, "Сканирующее окно").getByRole("switch", { name: "Смотреть кадр по частям" }).click();
    await apply(page);
    await expect(live.locator(".fr-n.new b")).toHaveText("0", { timeout: 10_000 });
    await fire();
    await fire();
    await expect(live.locator(".fr-n.new b")).toHaveText("2", { timeout: 6000 });
    return;
  }
  const prev = main(page).locator(".dw-prev");
  const tab = (name: RegExp) => prev.locator(".dw-seg button").filter({ hasText: name });
  await tab(/^Лента сработок$/).click();
  await expect(prev).toContainText("Сработки детектора по журналу сервера за последний час.", { timeout: 15_000 });
  await expect(prev).not.toContainText("Загрузка…");
  const thumbs = prev.locator(".dw-strip .dw-th");
  const n0 = await thumbs.count();
  expect((await fire()).status).toBe(200);
  await expect(thumbs).toHaveCount(Math.min(n0 + 1, 14));
  await expect(prev).toContainText("Заглушка: картинку кадра рисует консоль. Время и вид сработки — с сервера.");
  // До «Применить» плитка «Новые настройки» пуста
  await tab(/до и после/).click();
  await expect(prev.locator(".dw-k.b1.off")).toHaveCount(1);
  await expect(prev).toContainText("Нажать «Применить», чтобы сравнить сработки текущих и новых настроек.");
  // Сработка до «Применить» — секундой раньше: журнал сервера точен до секунды
  await page.waitForTimeout(2100);
  await sec(page, "Сканирующее окно").getByRole("switch", { name: "Смотреть кадр по частям" }).click();
  await apply(page);
  const strip = prev.locator("section.dw-cs");
  await expect(strip).toContainText("Сработки с новыми настройками", { timeout: 10_000 });
  await expect(prev.locator(".dw-k.b1:not(.off)")).toHaveCount(1);
  await expect(strip.locator(".dw-th")).toHaveCount(0);
  await fire();
  await fire();
  await expect(strip.locator(".dw-th")).toHaveCount(2, { timeout: 6000 });
  await expect(prev.locator(".dw-k.b1 .dw-k-v b")).toHaveText("2");
});
