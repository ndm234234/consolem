import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const id = (head: string, tail = "000000000000") => `${head}-4000-8000-${tail}`;
const MOTION = id("30000016-0000");
const LINE = id("30000025-0000");
const TRACKER = id("30000027-0001");
const NEURAL = id("30000027-0002");
const PASSAGE = id("30000027-0012");
const VISITORS = id("30000013-0074", "000000000002");

const propertiesOf = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units/${uid}`)).json()) as { properties: Record<string, unknown> }).properties;

async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}

/** Провести мышью по кадру; точки — доли кадра. */
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  const box = await page.getByRole("application").boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 4 });
  await page.mouse.up();
}

test("детектор: добавить исключение на кадре, сменить чувствительность, применить", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${MOTION}`);
  await page.getByRole("button", { name: "Исключение", exact: true }).click();
  await expect(page.getByText("Рисуем: исключение детектора")).toBeVisible();
  await drag(page, [0.12, 0.75], [0.3, 0.95]);
  await expect(page.getByText("Исключение 2").first()).toBeVisible();
  await page.getByRole("slider", { name: "Чувствительность" }).fill("20");
  await apply(page);
  const saved = await propertiesOf(stand.url, MOTION);
  expect(saved["sensitivity"]).toBe(20);
  const zones = saved["extraZones"] as { type: string; points: number[][] }[];
  expect(zones.map((z) => z.type)).toEqual(["ex", "ex"]);
  expect(zones[1]?.points).toHaveLength(4);
});

test("детектор линии: нарисовать линию", async ({ page, openApp, stand }) => {
  await openApp(`#node=${LINE}`);
  await expect(page.getByText(/Линия не нарисована/)).toBeVisible();
  await page.getByRole("button", { name: "Нарисовать линию" }).click();
  await drag(page, [0.2, 0.5], [0.8, 0.5]);
  await expect(page.getByText(/Линия не нарисована/)).toHaveCount(0);
  await apply(page);
  expect((await propertiesOf(stand.url, LINE))["zone"]).toMatchObject({ shape: "line" });
});

test("поддетектор: изменить, создать, убрать из черновика", async ({ page, openApp, stand }) => {
  await openApp(`#node=${PASSAGE}`);
  await expect(page.locator(".dw-sub").getByLabel("Имя", { exact: true })).toHaveValue("Въезд на парковку");
  await page.getByRole("button", { name: "В обе стороны" }).click();
  await page.getByRole("button", { name: "Все поддетекторы" }).click();

  const create = async (type: string) => {
    await page.getByRole("button", { name: "Создать поддетектор" }).click();
    await page.getByLabel("Найти тип поддетектора…").fill(type);
    await page.getByLabel("Найти тип поддетектора…").press("Enter");
  };
  await create("Остановка");
  await page.getByRole("button", { name: "Убрать поддетектор" }).click();
  await create("Остановка");
  await page.locator(".dw-sub").getByLabel("Имя", { exact: true }).fill("Стоянка");
  await apply(page);
  expect((await propertiesOf(stand.url, PASSAGE))["direction"]).toBe("both");
  const { items } = (await (await fetch(`${stand.url}/units?parentId=${TRACKER}`)).json()) as {
    items: { name: string; properties: Record<string, unknown> }[];
  };
  expect(items).toHaveLength(3);
  expect(items.find((u) => u.name === "Стоянка")?.properties["subdetectorKind"]).toBe("stop");
});

test("счётчик посетителей: щелчок по области меняет области местами", async ({ page, openApp, stand }) => {
  await openApp(`#node=${VISITORS}`);
  const was = await propertiesOf(stand.url, VISITORS);
  await page.locator("polygon").first().click();
  await expect(page.getByText("Консоль поменяла области местами")).toBeVisible();
  await apply(page);
  const now = await propertiesOf(stand.url, VISITORS);
  expect((now["zone"] as { points: unknown }).points).toEqual((was["zoneTo"] as { points: unknown }).points);
});

test("нейросеть: путь вручную, сервер файла не нашёл", async ({ page, openApp }) => {
  await openApp(`#node=${id("30000027-0002")}`);
  const file = page.locator("main select").filter({ hasText: "Указать путь вручную…" });
  await file.selectOption({ label: "Указать путь вручную…" });
  await page.locator(".nn-path input").fill("/models/none.ann");
  await expect(page.locator(".nn-path input")).toHaveValue("/models/none.ann");
  await page.locator(".nn-path").getByRole("button").click();
  await expect(page.locator("main .nn-err[role=alert]")).toContainText("не нашёл файл");
});

test("поддетектор удаляют шагом плана; уведомление возвращает его с правками", async ({ page, openApp, stand }) => {
  await openApp(`#node=${PASSAGE}`);
  await page.getByRole("button", { name: "В обе стороны" }).click();
  const remove = async () => {
    await page.getByRole("button", { name: "Удалить поддетектор…" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Пропадут линия и настройки поддетектора.");
    await dialog.getByRole("textbox").fill("1");
    await page.keyboard.press("Enter");
  };
  await remove();
  await expect(page.getByText("— Удалить: поддетектор «Въезд на парковку»")).toBeVisible();
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(page.locator(".dw-sub").getByLabel("Имя", { exact: true })).toHaveValue("Въезд на парковку");
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  await remove();
  expect((await fetch(`${stand.url}/units/${PASSAGE}`)).status).toBe(200);
  await apply(page);
  await expect.poll(async () => (await fetch(`${stand.url}/units/${PASSAGE}`)).status).toBe(404);
});

test("нейрофильтр: правка видна, план называет файл", async ({ page, openApp, stand }) => {
  await openApp(`#node=${TRACKER}`);
  const on = page.getByRole("switch", { name: "Отсеивать лишние объекты нейросетью" });
  await on.click();
  await expect(on).toHaveAttribute("aria-checked", "true");
  await on.click();
  await expect(on).toHaveAttribute("aria-checked", "false");
  await on.click();
  const file = page.getByLabel("Файл нейрофильтра");
  await file.selectOption({ index: 1 });
  await page.getByRole("button", { name: "Показать план (2)" }).click();
  await expect(page.getByRole("dialog").getByRole("cell", { name: "Файл нейрофильтра", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await apply(page);
  expect((await propertiesOf(stand.url, TRACKER))["neuralFilter"]).toMatchObject({ enabled: true });
});

test("нейросеть: файл не для этого процессора — консоль предлагает другой", async ({ page, openApp }) => {
  await openApp(`#node=${id("30000027-0002")}`);
  const plan = page.getByRole("button", { name: /^Показать план/ });
  // Процессор — список, как в старой (правки Максима 2026-12-14)
  const proc = page.getByLabel("Процессор", { exact: true });
  await proc.selectOption("gpu");
  await expect(plan).toBeVisible();
  await proc.selectOption("cpu");
  await expect(plan).toBeHidden();
  await page.getByLabel("Файл нейросети").selectOption("/opt/AxxonSoft/AxxonOne/Models/vehicle_v2.ann");
  const problem = page.getByRole("alert").filter({ hasText: "работает только на GPU NVIDIA, NPU Intel" });
  await problem.getByRole("button", { name: "Выбрать GPU NVIDIA" }).click();
  await expect(problem).toBeHidden();
  await plan.click();
  await expect(page.getByRole("dialog")).toContainText("vehicle_v2.ann");
});

// Размер окна — половина кадра: пока потоки камеры не прочитаны, консоль ставила 640 × 640
test("сканирующее окно: включить можно, когда размер кадра известен", async ({ page, openApp }) => {
  const NEURAL = id("30000027-0002");
  const CAMERA = id("30000041-0000");
  let free = () => {};
  const wait = new Promise<void>((go) => (free = go));
  await page.route(
    (url) => url.pathname === "/units" && url.searchParams.get("parentId") === CAMERA,
    async (route) => {
      await wait;
      await route.continue();
    },
  );
  await openApp(`#node=${NEURAL}`);
  const box = page.locator("main").getByRole("region", { name: "Сканирующее окно" });
  const on = box.getByRole("switch", { name: "Смотреть кадр по частям" });
  await expect(on).toBeDisabled();
  free();
  await on.click();
  await expect(box).toContainText("Окон на кадре: 4");
});

test("поток, декодер и сжатие кадра — словами: в списках, в плане и в имени переключателя", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${NEURAL}`);
  const main = page.getByRole("main");
  await main.getByRole("heading", { name: /^Тонкая настройка/ }).click();
  await main.getByLabel("Поток", { exact: true }).selectOption({ label: "Второй" });
  await main.getByLabel("Сжатие кадра", { exact: true }).selectOption({ label: "До 640 точек по ширине" });
  await expect(main.getByRole("switch", { name: "Смотреть кадр по частям", exact: true })).toHaveCount(1);
  await openApp(`#node=${NEURAL}&form=all`);
  const absent = main
    .getByLabel("Декодер видео")
    .getByRole("option", { name: "Нейропроцессор (NPU) — нет на сервере" });
  await expect(absent).toBeDisabled();
  const records = main.getByRole("switch", { name: "Показывать треки объектов", exact: true });
  await records.click();
  // Отметка «изменено» — пояснение, а не часть имени
  await expect(records).toHaveAccessibleDescription(/^изменено/);
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("row", { name: /Поток/ })).toContainText(/Основной.*Второй/);
  await expect(plan.getByRole("row", { name: /Сжатие кадра/ })).toContainText("До 640 точек по ширине");
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  expect(await propertiesOf(stand.url, NEURAL)).toMatchObject({ stream: "sub", frameWidth: 640 });
  await page.reload();
  await expect(main.getByLabel("Поток", { exact: true }).getByRole("option", { selected: true })).toHaveText("Второй");
});

// И-126: под именем — «1 изменение», внизу карточки — «2 изменения»
test("детектор: число правок называет одно место — низ карточки", async ({ page, openApp }) => {
  await openApp(`#node=${MOTION}`);
  const head = page.locator(".dw-head");
  await expect(head).toContainText("Детектор работает с этими настройками");
  await head.getByLabel("Имя").fill("Движение у входа");
  await expect(head).toContainText("Изменения не применены");
  await page.getByRole("slider", { name: "Чувствительность" }).fill("20");
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 2 изменения");
  await expect(page.getByText(/\d+ изменени[ея]/)).toHaveCount(1);
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(head).toContainText("Детектор работает с этими настройками");
});
