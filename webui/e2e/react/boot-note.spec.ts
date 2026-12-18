import { expect, test } from "../stand.ts";

// Надпись «Консоль загружается…»: webui/index.html, .boot в css/app.css, assets/load-guard.js. Здесь — язык надписи;
// когда она становится видна (через 4 с, opacity) и каркас — boot-frame.spec.ts: Playwright считает видимым и прозрачное
const BOOT = ".boot";

for (const [query, text] of [
  ["", "Консоль загружается…"],
  ["?lang=en", "The console is loading…"],
] as const) {
  test(`медленная загрузка: надпись «${text}» на языке страницы до первого экрана и пропадает`, async ({
    page,
    openApp,
  }) => {
    let release = () => {};
    const held = new Promise<void>((ok) => (release = ok));
    // Словарь приходит последним: код уже выполнен, а показать ещё нечего
    await page.route(/\/assets\/(ru|en)-[^/]+\.json$/, async (route) => {
      await held;
      await route.continue();
    });
    await openApp(query);
    await expect(page.locator(BOOT).getByText(text)).toBeVisible();
    await expect(page.locator(BOOT).locator("span:visible")).toHaveCount(1);
    release();
    await expect(page.getByRole("navigation").first()).toBeVisible();
    await expect(page.locator(BOOT)).toBeHidden();
  });
}

test("код не загрузился: вместо надписи — сообщение и «Обновить страницу»", async ({ page, openApp }) => {
  await page.route(/\/assets\/core-[^/]+\.js$/, (route) => route.abort());
  await openApp();
  await expect(page.getByRole("alert").getByRole("button", { name: "Обновить страницу" })).toBeVisible();
  await expect(page.locator(BOOT)).toHaveCount(0);
});
