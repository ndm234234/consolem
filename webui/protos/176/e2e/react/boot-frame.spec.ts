import { expect, test } from "../stand.ts";

// Прототип 176: экран загрузки — каркас консоли (index.html, src/boot.css). Надпись «Консоль загружается…» видна,
// только если загрузка идёт дольше 4 с; экранный диктор читает её сразу. Консоль пришла — экран загрузки уходит
const TEXT = "Консоль загружается…";

for (const motion of ["no-preference", "reduce"] as const) {
  test(`долгая загрузка (движение: ${motion}): надпись проявляется через 4 с, консоль её убирает`, async ({
    page,
    openApp,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    let release = () => {};
    const held = new Promise<void>((ok) => (release = ok));
    // Словарь приходит последним: код уже выполнен, а показать ещё нечего
    await page.route(/\/assets\/(ru|en)-[^/]+\.json$/, async (route) => {
      await held;
      await route.continue();
    });
    const start = Date.now();
    await openApp();
    const status = page.getByRole("status");
    // Диктор: надпись в области состояния с самого начала
    await expect(status.getByText(TEXT)).toBeAttached();
    const note = status.locator("p");
    await expect(note).toHaveCSS("opacity", "0");
    await expect(note).toHaveCSS("opacity", "1", { timeout: 10_000 });
    expect(Date.now() - start).toBeGreaterThanOrEqual(4000);
    release();
    await expect(page.getByRole("navigation").first()).toBeVisible();
    await expect(page.locator(".boot")).toBeHidden();
  });
}
