import type { Locator, Page } from "@playwright/test";
import { domainsOf, foreign } from "../options-plan.ts";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

// Подсказку видно, а не только записано в атрибуте: у кнопки со значком, у неактивной кнопки и у обрезанного текста.
const TRACKER = "30000027-0002-4000-8000-000000000000";
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const tip = (page: Page) => page.getByRole("tooltip");
// Скрытая подсказка остаётся на странице прозрачной: toBeVisible её не отличает
const isShown = async (page: Page, text: string) => {
  await expect(tip(page)).toHaveText(text);
  await expect(tip(page)).toHaveCSS("opacity", "1");
};
const isHidden = (page: Page) => expect(tip(page)).toHaveCSS("opacity", "0");
/** Навести мышь на место элемента: hover() ждёт, что элемент активен, а человек наводит и на серую кнопку. */
async function point(page: Page, at: Locator) {
  await at.scrollIntoViewIfNeeded();
  const box = await at.boundingBox();
  if (!box) throw new Error("Элемента нет на экране");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
}

test("кнопка со значком: подсказка по наведению и по фокусу, Esc её закрывает", async ({ page, openApp }) => {
  await openApp();
  const hide = page
    .getByRole("alert")
    .filter({ hasText: "Целостность системы нарушена" })
    .getByRole("button", { name: "Скрыть" });
  await isHidden(page);
  await point(page, hide);
  await isShown(page, "Скрыть");
  await page.mouse.move(700, 500);
  await isHidden(page);

  // С клавиатуры: Tab в Safari кнопки пропускает, поэтому клавиша и фокус отдельно
  await page.keyboard.press("Shift");
  await hide.focus();
  await isShown(page, "Скрыть");
  await page.keyboard.press("Escape");
  await isHidden(page);
});

test("неактивная кнопка: подсказка называет причину", async ({ page, openApp, stand }) => {
  await openApp("#opt=alarm");
  const third = (await domainsOf(stand.url)).find((d) => d.name === "Домен 3");
  await foreign(stand.url, `/units/${third?.uid ?? ""}`, { properties: { alarm: { engagement: "max" } } });
  const levels = page.locator(".op-dom").filter({ hasText: "Домен 3" }).getByRole("radio");
  await levels.filter({ hasText: "Средняя" }).click();
  const same = page.getByRole("button", { name: "Всем доменам как в «Домен 1»" });
  await expect(same).toBeDisabled();
  await point(page, same);
  await isShown(page, "Значения у доменов уже одинаковые");
  // Под мышью она не похожа на рабочую ссылку: та подчёркнута
  await expect(same).toHaveCSS("text-decoration-line", "none");

  // Другой администратор сменил значение, пока мышь на кнопке: причины больше нет, и старая не возвращается
  const first = (await domainsOf(stand.url)).find((d) => d.name === "Домен 1");
  await foreign(stand.url, `/units/${first?.uid ?? ""}`, { properties: { alarm: { engagement: "none" } } });
  await expect(same).toBeEnabled();
  await page.mouse.move(5, 5);
  await isHidden(page);
  await expect(same).not.toHaveAttribute("title");
});

test("проверка на архиве: у первой сработки «назад» неактивна и говорит почему", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  const check = page.getByRole("region", { name: "Проверка на архиве" });
  await check.getByRole("button", { name: "Проверить на архиве" }).click();
  await page.getByRole("button", { name: "Начать проверку" }).click();
  const back = page.getByRole("button", { name: /^Предыдущая сработка/ });
  await expect(back).toBeDisabled();
  await point(page, back);
  await isShown(page, "Предыдущей сработки нет");
  await point(page, page.getByRole("button", { name: /^Следующая сработка/ }));
  await isShown(page, "Следующая сработка (→)");
});

test("обрезанный текст: подсказка — он целиком; виден весь — подсказки нет", async ({ page, openApp }) => {
  // Без плавного появления: иначе лишняя подсказка в миг проверки ещё прозрачна
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  // Уже обычного: «Считыватель» не входит в столбец ни в одном браузере
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(`#node=${DOMAIN}&tab=cams`);
  await page.getByRole("radio", { name: /^СКУД · \d+$/ }).click();
  const table = page.getByRole("table");
  const first = table.getByRole("row", { name: /Датчик 0/ });
  await point(page, first.getByText("Датчик 0", { exact: true }));
  await page.clock.runFor(1000);
  await isHidden(page);
  await point(page, first.getByText("Считыватель", { exact: true }));
  await page.clock.runFor(1000);
  await isShown(page, "Считыватель");

  // Камер две, видна одна: подсказка называет обе
  await page.getByPlaceholder(/Название, адрес/).fill("Дверь серверной");
  await point(page, table.getByRole("cell", { name: /Коридор 1/ }));
  await page.clock.runFor(1000);
  await isShown(page, "Коридор 1, Коридор 2");
});
