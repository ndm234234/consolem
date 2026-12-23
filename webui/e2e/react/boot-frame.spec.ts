import { expect, test } from "../stand.ts";

// Экран загрузки — каркас консоли (webui/index.html, .boot в css/app.css). Надпись «Консоль загружается…» видна,
// только если загрузка идёт дольше 4 с; экранный диктор читает её сразу. Консоль пришла — экран загрузки уходит
// и его анимации встают. Без движения (prefers-reduced-motion) — ни одного перехода, надпись ждёт те же 4 с
const TEXT = "Консоль загружается…";

for (const motion of ["no-preference", "reduce"] as const) {
  test(`долгая загрузка (движение: ${motion}): надпись проявляется через 4 с, консоль её убирает`, async ({
    page,
    stand,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    let release = () => {};
    const held = new Promise<void>((ok) => (release = ok));
    // Словарь приходит последним: код уже выполнен, а показать ещё нечего
    await page.route(/\/assets\/(ru|en)-[^/]+\.json$/, async (route) => {
      await held;
      await route.continue();
    });
    // Не openApp: он ждёт, пока консоль покажет своё, а здесь она не запускается
    await page.goto(`${stand.url}/webui/dist/e2e/index.html`);
    const status = page.getByRole("status");
    // Диктор: надпись в области состояния с самого начала
    await expect(status.getByText(TEXT)).toBeAttached();
    const note = status.locator("p");
    await expect(note).toHaveCSS("opacity", "0");
    await expect(note).toHaveCSS("opacity", "1", { timeout: 10_000 });
    // Надпись ждёт 4 с от начала своей анимации, а не от начала загрузки страницы; без движения — без перехода
    // Типов DOM у сценариев нет: выражения — строкой, как в walk.spec.ts
    const timing =
      "[...document.querySelector('.boot p').getAnimations()].map((a) => [a.effect.getTiming().delay, a.effect.getTiming().duration])";
    expect(await page.evaluate(timing)).toEqual([[4000, motion === "reduce" ? 0 : 200]]);
    if (motion === "reduce") {
      // Каркас неподвижен: в области состояния нет ни одной идущей анимации, кроме надписи
      const moving =
        "document.querySelector('.boot').getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect.target !== document.querySelector('.boot p')).length";
      expect(await page.evaluate(moving)).toBe(0);
    }
    release();
    await expect(page.getByRole("navigation").first()).toBeVisible();
    await expect(page.locator(".boot")).toBeHidden();
    // Скрытый экран загрузки не крутит анимации всю работу консоли
    const running =
      "document.querySelector('.boot').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length";
    await expect.poll(() => page.evaluate(running)).toBe(0);
  });
}
