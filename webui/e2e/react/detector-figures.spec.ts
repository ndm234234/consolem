import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const id = (head: string, tail = "000000000000") => `${head}-4000-8000-${tail}`;
const MOTION = id("30000016-0000");
const LINE = id("30000025-0000");
const NEURAL = id("30000027-0002");
const CROWD = id("30000023-0000");
const PEOPLE = id("30000013-0078", "000000000002");
const WATER = id("30000013-0079", "000000000002");
type At = readonly [number, number];

const propertiesOf = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units/${uid}`)).json()) as { properties: Record<string, unknown> }).properties;

/** Показать план, проверить его слова и применить. */
async function apply(page: Page, ...words: RegExp[]) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  for (const word of words) await expect(dialog.getByRole("table")).toContainText(word);
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText(/^Применено: /).last()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
}

async function pixel(page: Page, [x, y]: At): Promise<At> {
  const stage = page.getByRole("application");
  await stage.scrollIntoViewIfNeeded();
  // Кадр сдвигается, пока карточка дочитывает остальное: ждём, когда он встанет
  let box = await stage.boundingBox();
  await expect(async () => {
    const was = box;
    await page.waitForTimeout(100);
    box = await stage.boundingBox();
    expect(box).toEqual(was);
  }).toPass();
  if (!box) throw new Error("кадра нет");
  return [box.x + x * box.width, box.y + y * box.height];
}
async function drag(page: Page, from: At, to: At) {
  await page.mouse.move(...(await pixel(page, from)));
  await page.mouse.down();
  await page.mouse.move(...(await pixel(page, to)), { steps: 4 });
  await page.mouse.up();
}

test("зона: название, передняя сторона и пересечение границы", async ({ page, openApp, stand }) => {
  await openApp(`#node=${MOTION}`);
  const open = () => page.locator(".dw-ar-t").first().click();
  const name = page.getByLabel("Название");
  await open();
  await expect(name).toHaveAttribute("placeholder", "Зона 1");
  await name.fill("Въезд");
  await expect(page.locator(".dw-ar-n").first()).toHaveText("Въезд");
  await apply(page, /Зона «Въезд»: название—Въезд/);
  expect((await propertiesOf(stand.url, MOTION))["zone"]).toMatchObject({ shape: "rect", name: "Въезд" });

  // Пустое название снимается и на сервере
  await name.fill("");
  await apply(page);
  expect((await propertiesOf(stand.url, MOTION))["zone"]).toEqual({
    shape: "rect",
    points: [
      [0.1, 0.15],
      [0.9, 0.85],
    ],
  });

  await page.getByLabel("Передняя сторона").selectOption("Сторона 2–3");
  await expect(page.locator(".dw-tx", { hasText: "передняя" })).toBeVisible();
  await page.getByLabel("Пересечение границы").selectOption("Внутрь");
  await expect(page.getByText(/войдёт в зону снаружи/)).toBeVisible();
  await expect(page.getByText(/детектор ждёт пересечения границы/)).toBeVisible();
  // Поле зоны — строка плана; точки зоны те же, строки «Зоны» нет
  await expect(page.getByRole("button", { name: "Показать план (2)" })).toBeVisible();
  await expect(page.locator(".dw-dirty")).toContainText("2 изменения");
  await apply(page, /Зона «Зона 1»: передняя сторонаНетСторона 2–3/, /Зона «Зона 1»: пересечение границыНетВнутрь/);
  const saved = { shape: "polygon", frontEdge: 1, crossing: "in" };
  expect((await propertiesOf(stand.url, MOTION))["zone"]).toMatchObject(saved);

  // Новая точка до передней стороны: сторона та же, номер другой; её точку удалили — стороны нет
  const front = page.getByLabel("Передняя сторона");
  await page.locator(".dw-pt-n").first().click();
  await page.getByRole("button", { name: "Точка", exact: true }).click();
  await expect(front).toHaveValue("2");
  await page.getByRole("button", { name: "Удалить точку 3" }).click();
  await expect(front).toHaveValue("");
  await expect(page.getByText(/больше не имеет передней стороны/)).toBeVisible();
});

test("ломаная линия: щелчки, новая точка, название", async ({ page, openApp, stand }) => {
  await openApp(`#node=${LINE}`);
  await page.getByRole("button", { name: "Нарисовать линию" }).click();
  for (const at of [[0.2, 0.5], [0.5, 0.5]] as const) await page.mouse.click(...(await pixel(page, at))); // prettier-ignore
  await expect(page.getByText(/Чтобы закончить линию/)).toBeVisible();
  await page.mouse.dblclick(...(await pixel(page, [0.8, 0.3])));
  await expect(page.locator(".dw-tx", { hasText: /^A$/ })).toHaveCount(2);
  const line = page.locator(".dw-l");
  await expect(line).toHaveCSS("stroke-width", "1.6px");
  await page.mouse.click(...(await pixel(page, [0.65, 0.4])), { button: "right" });
  await expect(page.locator(".dw-pt")).toHaveCount(4);
  await page.getByRole("button", { name: "Удалить точку 2" }).click();
  await page.getByRole("button", { name: "Удалить точку 1" }).click();
  await expect(page.getByRole("button", { name: "Удалить точку 1" })).toBeDisabled();
  await page.getByRole("button", { name: "Точка", exact: true }).click();
  await page.getByLabel("Название").fill("Забор");
  await page.getByRole("button", { name: /\(A → B\)/ }).click();
  // Линии не было — точки не «другие»; направления не было — действовало «В обе стороны»
  await apply(
    page,
    /Линия A → B—3 точки(?!,)/,
    /Название линии—Забор/,
    /НаправлениеВ обе стороныОт A к B(?! изменено)/,
  );
  const zone = (await propertiesOf(stand.url, LINE))["zone"] as { points: unknown[] };
  expect(zone).toMatchObject({ shape: "polyline", name: "Забор" });
  expect(zone.points).toHaveLength(3);
});

test("трекер: рейки калибровки", async ({ page, openApp, stand }) => {
  await openApp(`#node=${NEURAL}`);
  const section = page.getByRole("region", { name: "Калибровка перспективы" });
  const add = section.getByRole("button", { name: "Рейка", exact: true });
  await add.click();
  await expect(section.getByText(/не примет одну или две рейки/)).toBeVisible();
  await expect(page.getByText(/Тянуть нижний конец рейки/)).toBeVisible();
  await add.click();
  await add.click();
  await section.getByRole("switch").click();
  await expect(section.getByRole("status")).toHaveCount(0);
  await expect(page.locator(".dw-rod")).toHaveCount(3);
  await drag(page, [0.22, 0.95], [0.27, 0.93]);
  await section.getByLabel("Высота рейки").first().fill("2.5");
  await apply(page, /Рейки калибровки—3 рейки/);
  const saved = await propertiesOf(stand.url, NEURAL);
  expect(saved["objectCalibration"]).toBe(true);
  const rods = saved["levelingRods"] as { points: [At, At]; heightM: number }[];
  expect(rods).toHaveLength(3);
  expect(rods[0]?.heightM).toBe(2.5);
  const [base, top] = rods[0]?.points ?? [];
  expect(base?.[0]).toBeCloseTo(0.27, 2);
  expect(base?.[1]).toBeCloseTo(0.93, 2);
  expect(top?.[0]).toBe(base?.[0]);
});

test("толпа: рамка размера человека", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CROWD}`);
  const section = page.getByRole("region", { name: "Размер человека" });
  await section.getByRole("button", { name: "Задать на кадре" }).click();
  await expect(page.locator(".dw-hs")).toBeInViewport();
  await drag(page, [0.325, 0.68], [0.375, 0.58]);
  await expect(section.getByLabel("Ширина")).toHaveValue(/^1[45]/);
  await apply(page, /Размер человека/);
  const [w, h] = (await propertiesOf(stand.url, CROWD))["humanSize"] as [number, number];
  expect(w).toBeCloseTo(0.15, 2);
  expect(h).toBeCloseTo(0.38, 2);
});

test("счётчик людей: область и сектора", async ({ page, openApp, stand }) => {
  await openApp(`#node=${PEOPLE}`);
  await expect(page.locator(".dw-pcs")).toHaveCount(2);
  await expect(page.locator("#dwRight .g select")).toHaveCount(0);
  const ray = page.getByLabel("Луч 2", { exact: true });
  // Кадр сдвигается, пока карточка дочитывает остальное: pixel ждёт, когда он встанет
  await pixel(page, [0.46, 0.9]);
  await page.locator('[data-hit="people:a1"]').hover();
  await page.mouse.down();
  await page.mouse.move(...(await pixel(page, [0.46, 0.9])), { steps: 4 });
  await page.mouse.up();
  await expect(ray).toHaveValue(/^1[78]\d$/);
  await ray.fill("270");
  await expect(page.getByText(/Лучи совпадают/)).toBeVisible();
  await ray.fill("180");
  await expect(page.getByText("180° – 270°")).toBeVisible();
  await drag(page, [0.62, 0.97], [0.72, 0.97]);
  await apply(page, /Область счётчикаестьдругие точки на кадре/, /Сектор «Вход»270°–90°270°–180°/);
  const zone = (await propertiesOf(stand.url, PEOPLE))["peopleZone"] as { rect: [At, At]; entryDeg: number[] };
  expect(zone.entryDeg).toEqual([270, 180]);
  expect(zone.rect[1][0]).toBeCloseTo(0.72, 2);
});

test("уровень воды: шкала, отметка линии, убрать с кадра", async ({ page, openApp, stand }) => {
  await openApp(`#node=${WATER}`);
  await expect(page.locator(".dw-wll")).toHaveCount(2);
  const min = page.getByLabel("Наименьшее значение шкалы");
  await min.fill("30");
  await expect(page.getByText(/Наименьшее значение шкалы не меньше/)).toBeVisible();
  await min.fill("0");
  await page.getByLabel("Наибольшее значение шкалы").fill("25");
  await drag(page, [0.8, 0.26], [0.78, 0.23]);
  await page.getByLabel("Отметка верхней линии").fill("20");
  await expect(page.locator(".dw-tx", { hasText: "событие · 20" })).toBeVisible();
  await apply(page, /Отметка верхней линии15.56203/, /Наибольшее значение шкалы2025/);
  const gauge = (await propertiesOf(stand.url, WATER))["waterGauge"] as { max: number; eventLine: [At, At] };
  expect(gauge.max).toBe(25);
  expect(gauge.eventLine[0][1]).toBe(gauge.eventLine[1][1]);
  await page.getByRole("button", { name: "Убрать с кадра" }).click();
  await expect(page.getByText(/Шкалы нет/)).toBeVisible();
  await expect(page.locator(".dw-wls")).toHaveCount(0);
  await apply(page);
  expect(await propertiesOf(stand.url, WATER)).not.toHaveProperty("waterGauge");
});

test("клавиши кадра: точка из списка и начатая зона, когда фокус не на кадре", async ({ page, openApp }) => {
  await openApp(`#node=${MOTION}`);
  await page.locator(".dw-ar-t").first().click();
  const rows = page.locator(".dw-pt");
  await expect(rows).toHaveCount(4);
  // Зона выбрана, точка — нет: Delete ничего не убирает
  await page.keyboard.press("Delete");
  await expect(rows).toHaveCount(4);
  await page.locator(".dw-pt-n").nth(1).click();
  // Печатают в поле — клавиша полю
  await page.getByLabel("Название").press("Delete");
  await expect(rows).toHaveCount(4);
  await page.locator(".dw-pt-n").nth(2).click();
  await page.keyboard.press("Delete");
  await expect(rows).toHaveCount(3);

  // Потянули угол — точка осталась выбранной; щелчок мимо снимает выбор
  await drag(page, [0.9, 0.15], [0.8, 0.3]);
  await expect(page.locator(".dw-pt.sel")).toHaveCount(1);
  await page.mouse.click(...(await pixel(page, [0.03, 0.95])));
  await expect(page.locator(".dw-ar.sel")).toHaveCount(0);

  const start = page.getByRole("button", { name: "Исключение", exact: true });
  const figures = page.locator(".dw-ar");
  const n = await figures.count();
  const points = async () => {
    await start.click();
    for (const at of [[0.2, 0.2], [0.4, 0.2], [0.4, 0.5]] as const) await page.mouse.click(...(await pixel(page, at))); // prettier-ignore
    await page.locator(".dw-hint").first().click();
    await expect(page.getByRole("application")).not.toBeFocused();
  };
  await points();
  await page.keyboard.press("Escape");
  await expect(page.locator(".dw-stage.draw")).toHaveCount(0);
  await expect(figures).toHaveCount(n);
  await points();
  await page.keyboard.press("Enter");
  await expect(figures).toHaveCount(n + 1);
});

test("точка зоны: число больше предела — предел", async ({ page, openApp }) => {
  await openApp(`#node=${MOTION}`);
  await page.locator(".dw-ar-t").first().click();
  const x = page.getByLabel("Точка 1: X");
  await x.fill("150");
  await x.blur();
  await expect(x).toHaveValue("100");
  await x.press("ArrowDown");
  await expect(x).toHaveValue("99.5");
  await expect(page.locator(".dw-pt").first()).toHaveClass(/sel/);
});
