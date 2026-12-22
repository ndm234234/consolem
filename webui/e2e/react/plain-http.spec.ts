import { expect, onPageError, test } from "../stand.ts";

// Страница по HTTP не с этого компьютера: у браузера нет crypto.randomUUID и буфера обмена (запрос w2c 212500Z).
// Адрес 127.0.0.1 браузер считает безопасным, поэтому стенд открыт под чужим именем.
const HOST = "console.test";
test.skip(({ browserName }) => browserName !== "chromium", "имя стенду даёт ключ запуска Chromium");
test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] } });

test("консоль по HTTP под чужим именем: открывается, показывает уведомление, ошибок нет", async ({ page, stand }) => {
  const errors: string[] = [];
  onPageError(page, (e) => errors.push(e));
  await page.goto(`${stand.url.replace("127.0.0.1", HOST)}/webui/dist/e2e/index.html`);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  expect(await page.evaluate("[isSecureContext, 'randomUUID' in crypto]")).toEqual([false, false]);
  await page.getByRole("button", { name: "Серверы", exact: true }).first().click();
  await page
    .getByRole("button", { name: /^\d+(\.\d+){3}/ })
    .first()
    .click();
  await expect(page.getByText("Браузер не дал скопировать")).toBeVisible();
  expect(errors).toEqual([]);
});
