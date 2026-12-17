import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Правило детектора в той же очереди, что и операция детектора (старая 68cef2e5): одно «Применить» с правкой детектора
// и правкой блока «Правило детектора» шлёт сначала операцию, а правило — после неё и только когда она прошла.
// Операция не прошла — правила нет, «Повторить неудачные» шлёт операцию, затем правило. «Отменить» убирает и правило
const DET = "30000016-0000-4000-8000-000000000000"; // «Детектор движения» на камере «Главный вход»

interface Rule {
  id: string;
  triggers: { match: Record<string, unknown> }[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rulesOf = async (url: string) =>
  (await read<{ items: Rule[] }>(`${url}/rules`)).items.filter(
    (r) => r.triggers.length === 1 && r.triggers[0]?.match["detector"] === DET,
  );
/** Свойства детектора на сервере: правка окна их меняет. */
const propsOf = async (url: string) =>
  JSON.stringify((await read<{ properties: unknown }>(`${url}/units/${DET}`)).properties);

const main = (page: Page) => page.locator("main");
const block = (page: Page) => main(page).locator(".drl");

/** Черновик: «Не больше: ширина» объекта 40 и «Записывать видео при срабатывании». */
async function draft(page: Page) {
  // Третье число окна — «Не больше: ширина» (в старой у полей размера нет подписи)
  const wide = main(page).getByRole("spinbutton").nth(2);
  await expect(wide).toHaveValue("50", { timeout: 15_000 });
  await wide.fill("40");
  await wide.press("Tab");
  await main(page)
    .getByRole("tab", { name: /^Автоматизация/ })
    .click();
  await expect(block(page)).toBeVisible({ timeout: 15_000 });
  await block(page).getByRole("button", { name: "Записывать видео при срабатывании" }).click();
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 2 изменения");
}
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page.getByRole("button", { name: /^Применить \(/ }).click();
}

test("правило детектора уходит после операции детектора; «Отменить» убирает и его", async ({
  page,
  openApp,
  stand,
}) => {
  test.setTimeout(60_000);
  await openApp(`#node=${DET}`);
  const was = await propsOf(stand.url);
  const order: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === "POST" && (path === "/operations" || path === "/rules")) order.push(`${path}>`);
  });
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.request().method() === "POST" && (path === "/operations" || path === "/rules")) order.push(`<${path}`);
  });
  await draft(page);
  await apply(page);
  await expect.poll(async () => (await rulesOf(stand.url)).length, { timeout: 15_000 }).toBe(1);
  expect(await propsOf(stand.url)).not.toBe(was);
  // Запрос правила — после ответа на операцию
  // Стенд мы читаем сами, а о запросах страницы узнаём событием: оно приходит позже
  await expect.poll(() => order).toContain("/rules>");
  expect(order.indexOf("/rules>")).toBeGreaterThan(order.indexOf("</operations"));
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect.poll(async () => (await rulesOf(stand.url)).length, { timeout: 15_000 }).toBe(0);
  await expect.poll(() => propsOf(stand.url), { timeout: 15_000 }).toBe(was);
});

test("операция детектора не прошла — правила нет; «Повторить неудачные» — операция, затем правило", async ({
  page,
  openApp,
  stand,
}) => {
  test.setTimeout(60_000);
  await openApp(`#node=${DET}`);
  const was = await propsOf(stand.url);
  await draft(page);
  // Сервер не принял операцию целиком
  const ops = (u: URL) => u.pathname === "/operations";
  await page.route(ops, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 500,
          contentType: "application/problem+json",
          body: JSON.stringify({ type: "about:blank", title: "Сбой", status: 500, code: "INTERNAL" }),
        })
      : route.continue(),
  );
  await apply(page);
  const retry = page.getByRole("button", { name: /^Повторить неудачные/ });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  expect(await rulesOf(stand.url)).toHaveLength(0);
  expect(await propsOf(stand.url)).toBe(was);
  // Повтор: операция, затем правило
  await page.unroute(ops);
  await retry.click();
  await expect.poll(async () => (await rulesOf(stand.url)).length, { timeout: 15_000 }).toBe(1);
  expect(await propsOf(stand.url)).not.toBe(was);
});
