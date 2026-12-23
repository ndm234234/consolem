import type { Page } from "@playwright/test";
import { CHAPTERS, topicOf } from "../../src/sections/learn/chapters.ts";
import { expect, test } from "../stand.ts";

test.use({ ui: "new", look: "asIs" });
const panel = (page: Page) => page.locator("#tourPanel");
const act = (page: Page, name: string) => page.locator(`[data-show=${name}]`);

/** Пройти главу до последнего шага. Шаг не нашёл свой элемент — показ прерван. */
async function play(page: Page) {
  const phase = () => panel(page).getAttribute("data-phase");
  let now: string | null = null;
  await expect(async () => {
    now = await phase();
    if (now === "play") await act(page, "next").click({ timeout: 300 });
    expect(["ended", "broken"]).toContain(now);
  }).toPass({ intervals: [50], timeout: 60_000 });
  expect(now).toBe("ended");
}

test.describe("все темы проходят до последнего шага", () => {
  // Скорость показа 8× (как кнопка «8×»): проверяем шаги, а не паузы. Скорость 1× — ночью (docs/tests-reorg.md, О7)
  test.beforeEach(async ({ page }) => {
    if (!process.env["LEARN_1X"]) await page.addInitScript(() => sessionStorage.setItem("tourSpeed", "8"));
  });
  for (const id of CHAPTERS)
    test(id, async ({ page, openApp }) => {
      test.setTimeout(90_000);
      await openApp(`?demo&tour=${topicOf(id)}&ch=${id}&play`);
      await play(page);
    });
});

test("раздел: тема, глава, запуск и выход на прежний адрес", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Обучение" }).click();
  await page.locator("main").getByRole("button", { name: "Как найти объект в дереве" }).click();
  await page.locator("main .lrn-tbl").getByRole("button", { name: "Отбор по статусу" }).click();
  await page.locator("main").getByRole("button", { name: "Смотреть" }).click();
  await page.getByRole("button", { name: "Запустить показ" }).click();
  await expect(panel(page)).toBeVisible();
  await expect(page.getByText("Учебные данные.")).toBeVisible();
  await act(page, "exit").click();
  await expect(page.getByRole("heading", { name: "Отбор по статусу" })).toBeVisible();
  await expect(page.getByText("Учебные данные.")).toHaveCount(0);
});

test("конец главы: следующая глава, после последней её нет", async ({ page, openApp }) => {
  await openApp("?demo&tour=tag-track&ch=tag-track.ov&play");
  await play(page);
  await act(page, "nextChapter").click();
  await expect(page).toHaveURL(/ch=tag-track\.mode/);
  await play(page);
  await expect(act(page, "nextChapter")).toHaveCount(0);
});

test("вся тема: глава за главой", async ({ page, openApp }) => {
  await openApp("?demo&tour=bulk&all&play");
  await expect(async () => {
    if (!page.url().includes("ch=bulk.apply")) await act(page, "next").click({ timeout: 300 });
    expect(page.url()).toContain("ch=bulk.apply");
  }).toPass({ intervals: [50], timeout: 30_000 });
  await play(page);
});

test("показ не меняет хранилище браузера и не обращается к серверу", async ({ page, openApp }) => {
  await openApp();
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  const keys = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const was = await keys();
  const asked: string[] = [];
  // Запросы первой страницы ещё идут: считаем только те, что отправил показ
  await page.goto("about:blank");
  page.on("request", (r) => {
    const ours = r.url().includes("/assets/"); // словари — файлы самой консоли
    if (!ours && ["fetch", "eventsource", "websocket"].includes(r.resourceType())) asked.push(r.url());
  });
  await openApp("?demo&tour=bulk&ch=bulk.apply&play");
  await play(page);
  expect(asked).toEqual([]);
  await openApp();
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  expect(await keys()).toBe(was);
});

test("показ нельзя запустить: отказ вместо консоли", async ({ page, openApp }) => {
  await openApp("?demo&demoFail=storage");
  await expect(page.locator("#tree")).toHaveCount(0);
  await expect(page.getByRole("button").first()).toBeVisible();
  await page.getByRole("button").first().click();
  await expect(page.locator("#tree")).toBeVisible();
});

test("незнакомая глава открывает тему, незнакомая тема — первый экран", async ({ page, openApp }) => {
  await openApp("#learn=tree.none");
  await expect(page.getByRole("heading", { name: "Как найти объект в дереве" })).toBeVisible();
  await expect(page.locator("main .nt")).toBeVisible();
  await openApp("?again#learn=none");
  await expect(page.getByRole("heading", { name: "Обучение" })).toBeVisible();
});
