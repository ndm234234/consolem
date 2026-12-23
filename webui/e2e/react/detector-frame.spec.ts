import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Кадр детектора: рамки размера, живое видео, «Нарисовать зоны»
test.use({ ui: "new" });
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const MOTION = "30000016-0000-4000-8000-000000000000";
const FRAME = "Кадр камеры с зонами детектора";
type At = readonly [number, number];

const sizeOf = async (url: string) =>
  ((await (await fetch(`${url}/units/${MOTION}`)).json()) as { properties: { objectSize: { min: At; max: At } } })
    .properties.objectSize;

/** Тянуть по кадру: доли кадра. */
async function drag(page: Page, from: At, to: At) {
  const stage = page.getByRole("application", { name: FRAME });
  await stage.scrollIntoViewIfNeeded();
  let box = await stage.boundingBox();
  // Кадр сдвигается, пока карточка дочитывает остальное
  await expect(async () => {
    const was = box;
    await page.waitForTimeout(100);
    box = await stage.boundingBox();
    expect(box).toEqual(was);
  }).toPass();
  if (!box) throw new Error("кадра нет");
  const { x, y, width, height } = box;
  await page.mouse.move(x + from[0] * width, y + from[1] * height);
  await page.mouse.down();
  await page.mouse.move(x + to[0] * width, y + to[1] * height, { steps: 5 });
  await page.mouse.up();
}

test("рамки размера: угол меняет размер, сама рамка только переезжает", async ({ page, openApp, stand }) => {
  await openApp(`#node=${MOTION}`);
  const section = page.getByRole("region", { name: "Размер объекта" });
  await section.getByRole("button", { name: "Показать на кадре" }).click();
  const width = section.getByRole("spinbutton", { name: "Не больше: ширина" });
  const height = section.getByRole("spinbutton", { name: "Не больше: высота" });
  const big = page.locator(".dw-sz").nth(1);
  await expect(page.locator(".dw-sz")).toHaveCount(2);
  // Рамка «макс.»: 50 × 60 % кадра, середина низа — (0.5, 0.97). Берут её за линию: у левого верхнего угла линия сплошная
  await drag(page, [0.2545, 0.37], [0.3045, 0.32]);
  await expect.poll(async () => Number(await big.getAttribute("x"))).toBeCloseTo(48, 0);
  await expect(width).toHaveValue("50");
  await expect(height).toHaveValue("60");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  // Низ теперь на (0.55, 0.92), угол — на (0.8, 0.32): тянем до 40 % ширины и 50 % высоты
  await drag(page, [0.8, 0.32], [0.75, 0.42]);
  await expect(width).toHaveValue(/^(39|40)/);
  await expect(height).toHaveValue(/^(49|50)/);
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect.poll(async () => (await sizeOf(stand.url)).max[0]).toBeCloseTo(0.4, 1);
  const saved = await sizeOf(stand.url);
  expect(saved.max[1]).toBeCloseTo(0.5, 1);
  expect(saved.min).toEqual([0.02, 0.04]);
});

test("живое видео под зонами: идёт само и без звука; стоп-кадр; отказ — словами", async ({
  page,
  browserName,
  openApp,
}) => {
  // На машинах GitHub WebKit не соединяется сам с собой (учебный шлюз — в той же странице)
  test.skip(!!process.env["CI"] && browserName === "webkit", "видео в Safari на GitHub");
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/live$/.test(r.url())) asked.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  await openApp(`#node=${MOTION}`);
  const video = page.getByRole("application", { name: FRAME }).locator("video");
  // 4 — кадры идут: HAVE_ENOUGH_DATA
  await expect(video).toHaveJSProperty("readyState", 4);
  await expect(video).toHaveJSProperty("paused", false);
  expect(asked).toEqual(["POST /units/30000013-0000-4000-8000-000000000000/live"]);
  await expect(video).toHaveJSProperty("muted", true);
  const tag = page.locator(".dw-tag");
  await expect(tag).toHaveText("Живое видео");
  await page.getByRole("main").getByText("Стоп-кадр", { exact: true }).click();
  await expect(tag).toHaveText("Стоп-кадр");
  await expect(video).toHaveJSProperty("paused", true);

  await page.route(/\/live$/, (route) => route.fulfill({ status: 404, json: { error: "stream refused" } }));
  await page.reload();
  await expect(page.getByRole("application", { name: FRAME }).getByText("Кадр этой камеры недоступен")).toBeVisible();
  await expect(tag).toHaveCount(0);
  // Зоны рисуют и без видео
  await expect(page.locator("[data-hit]").first()).toBeAttached();
});

test("«Нарисовать зоны»: первым открывается детектор линии, у которого линии нет", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&slice=det`);
  const main = page.getByRole("main");
  await main.getByPlaceholder("Имя, вид, камера или модель…").fill("Детектор");
  for (const name of ["Детектор 4", "Детектор 5", "Детектор 10"])
    await main.getByRole("checkbox", { name: `Отметить ${name}`, exact: true }).check();
  await page.getByRole("button", { name: "К выборке (3)" }).click();
  await page.getByRole("button", { name: "Нарисовать зоны" }).click();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Детектор 10");
  await expect(page.getByRole("main").getByText(/^Пересечение линии · /)).toBeVisible();
});
