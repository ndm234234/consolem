import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

// Запрос ngp 115658Z, решение 105200Z (B2): поиск продлевает другой клиент — «Остановить» получает 409 BUSY с
// params.reason otherClient, и консоль говорит это словами
const DOMAIN = "10000001-0000-4000-8000-000000000000";

test("остановка поиска, который продлевает другой клиент: текст отказа", async ({ page, stand }) => {
  // Часы стоят: поиск не кончится сам, пока окно его ждёт
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: true }),
  });
  await page.route(/\/discovery$/, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await route.fulfill({
      status: 409,
      headers: { "Content-Type": "application/problem+json" },
      body: JSON.stringify({
        code: "BUSY",
        message: "Поиск продлевает другой клиент",
        params: { reason: "otherClient" },
      }),
    });
  });
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  const stop = page.getByRole("button", { name: "Остановить" });
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(page.getByText("Поиск продолжает другой клиент. Он закончится сам")).toBeVisible();
});
