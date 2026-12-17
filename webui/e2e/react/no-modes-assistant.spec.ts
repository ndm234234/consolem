import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../stand.ts";

// Система без режимов и ассистента, как NGP (контракт 0.88.0, «Группы возможностей»): в интерфейсе нет ни одного их
// следа. Стенд на эти операции отвечает 404 NO_ROUTE.
test.use({ ui: "new" });

const GONE = ["getModes", "putModes", "getModeCurrent", "setModeCurrent", "assistTurn"];
const WINDOWS = /MaintenanceWindow/;
// «Только журнал» и прочие режимы правила сюда не входят: ищем слова о режимах объекта
const MODE_WORDS =
  /Режимы|[Вв]ыключен[оы]? режимом|[Рр]ежим объекта|Режим может|режимы будут|Обычная работа|обслуживан/;

test("без режимов и ассистента: их нет на экране и в запросах", async ({ page, openApp, stand }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (/\/(modes|assist|maintenance-windows)(\/|$)/.test(pathname)) asked.push(pathname);
  });
  const demo = JSON.parse(
    await readFile(path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json"), "utf8"),
  ) as { reference: { capabilities: { operations: string[]; features: string[] } } };
  const { operations, features } = demo.reference.capabilities;
  await openApp();
  const url = page.url();
  // Открытая консоль на сброс стенда перечитывает и режимы: её запросы — не новой страницы. Сначала уходим с неё
  await page.goto("about:blank");
  const res = await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture: "demo",
      freezeClock: false,
      fixturePatch: {
        reference: {
          capabilities: {
            operations: operations.filter((o) => !GONE.includes(o) && !WINDOWS.test(o)),
            features: features.filter((f) => f !== "assist"),
          },
        },
      },
    }),
  });
  expect(res.ok).toBe(true);
  asked.length = 0;
  await page.goto(url);

  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: "Сменить тему" })).toBeVisible();
  await expect(header.getByRole("button", { name: /Ассистент/ })).toHaveCount(0);
  await expect(header.getByRole("button", { name: /[Рр]ежим/ })).toHaveCount(0);

  // Обзор: причины простоя — без режимов и окон
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Выключены", exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(MODE_WORDS);

  // Расписания от режимов не зависят: ветка есть, подсказка — без режимов
  await page.getByRole("treeitem").filter({ hasText: "Расписания" }).first().click();
  await expect(page.getByText("Где используется")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(MODE_WORDS);

  // Правило: блока «Выключают режимы» нет
  await page.getByRole("treeitem", { name: "Сирена по двери" }).click();
  await expect(page.getByRole("heading", { name: "Сирена по двери" })).toBeVisible();
  await expect(page.getByLabel("Запусков в минуту")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(MODE_WORDS);

  // Поиск в шапке не предлагает спросить ассистента
  await page.keyboard.press("Control+k");
  await page.keyboard.type("такого нигде нет");
  await expect(page.locator("body")).not.toContainText("ссистент");
  expect(asked).toEqual([]);
});
