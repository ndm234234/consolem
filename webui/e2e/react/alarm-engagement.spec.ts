import type { Page } from "@playwright/test";
import {
  applyOptions,
  type Domain,
  domainsOf,
  foot,
  foreign,
  isOnline,
  openPlan,
  rowOf,
  undoOptions,
} from "../options-plan.ts";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

// «Опции» → «Обработка тревог» → «Индикация тревог»: насколько заметно клиент оператора показывает тревогу, которую ещё не
// взяли в работу. Значение у доменов одно — уровень выбирают схемой; разные — кнопками каждого домена под схемами.
const LABEL = "Вовлечённость оператора в тревогу";
const engagement = (d: Domain) => (d.properties.alarm as { engagement?: string } | undefined)?.engagement ?? "medium";
const levels = async (url: string) =>
  Object.fromEntries((await domainsOf(url)).map((d) => [d.name, engagement(d)] as const));
const setLevel = async (url: string, name: string, level: string) => {
  const domain = (await domainsOf(url)).find((d) => d.name === name);
  if (!domain) throw new Error(`В наборе нет домена «${name}»`);
  await foreign(url, `/units/${domain.uid}`, { properties: { alarm: { engagement: level } } });
};
const level = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`) });
/** Ряд кнопок одного домена. */
const domainRow = (page: Page, name: string) =>
  page
    .locator(".op-dom")
    .filter({ hasText: name })
    .filter({ has: page.getByRole("radiogroup", { name: LABEL }) });
const topOf = async (page: Page, label: string) => (await rowOf(page, label).boundingBox())?.y;
/** Сколько анимаций идёт на странице сейчас. */
const moving = (page: Page) =>
  page.evaluate<number>(`document.getAnimations().filter((a) => a.animationName?.startsWith("al-")).length`);

test("уровень выбирают схемой: правка ждёт в плане, «Применить» пишет во все домены на связи, «Отменить» возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=alarm");
  const before = await domainsOf(stand.url);
  await expect(page.getByRole("radiogroup", { name: LABEL })).toHaveCount(1);
  await expect(page.getByRole("radio")).toHaveCount(3);
  await expect(level(page, "Средняя")).toBeChecked();
  const top = await topOf(page, "Время на реакцию");

  // Щелчок по самой картинке, а не по радиокнопке
  await page
    .locator("label")
    .filter({ hasText: "Максимальная" })
    .click({ position: { x: 60, y: 60 } });
  await expect(level(page, "Максимальная")).toBeChecked();
  await expect(rowOf(page, LABEL)).toContainText("изменено");
  expect(await topOf(page, "Время на реакцию"), "соседняя карточка стоит на месте").toBe(top);
  await expect(foot(page)).toContainText(LABEL);
  expect(await levels(stand.url), "до «Применить» сервер прежний").toEqual(
    Object.fromEntries(before.map((d) => [d.name, engagement(d)])),
  );
  const plan = await openPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: LABEL }).first()).toContainText(/Средняя\s*Максимальная/);
  await plan.getByRole("button", { name: "Назад" }).click();

  await applyOptions(page);
  for (const [i, d] of (await domainsOf(stand.url)).entries()) {
    const was = before[i];
    if (!was) throw new Error("доменов стало больше");
    const { engagement: now, ...rest } = d.properties.alarm as Record<string, unknown>;
    const { engagement: old, ...others } = was.properties.alarm as Record<string, unknown>;
    expect(now, d.name).toBe(isOnline(d) ? "max" : old);
    expect(rest, `${d.name}: остальные поля тревог прежние`).toEqual(others);
  }
  await undoOptions(page);
  await expect.poll(() => levels(stand.url)).toEqual(Object.fromEntries(before.map((d) => [d.name, engagement(d)])));
  // Отмена возвращает домены по одному: пока значения разные, на экране строки доменов
  await expect(page.getByRole("radiogroup", { name: LABEL })).toHaveCount(1);
  await expect(level(page, "Средняя")).toBeChecked();
});

test("стрелки меняют уровень с клавиатуры", async ({ page, openApp }) => {
  await openApp("#opt=alarm");
  await level(page, "Средняя").focus();
  await page.keyboard.press("ArrowRight");
  await expect(level(page, "Максимальная")).toBeChecked();
  await expect(level(page, "Максимальная")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(level(page, "Средняя")).toBeChecked();
  await expect(foot(page), "вернули прежнее — правки нет").toBeHidden();
});

test("разные значения: у каждого домена свой ряд кнопок, правка пишется только в него; «Всем доменам как…» снова даёт выбор схемой", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=alarm");
  await setLevel(stand.url, "Домен 1", "none");
  await setLevel(stand.url, "Домен 3", "max");
  const chosen = (name: string) => domainRow(page, name).getByRole("radio", { checked: true });
  await expect(chosen("Домен 1")).toHaveText("Отсутствует");
  await expect(chosen("Домен 2")).toHaveText("Средняя");
  await expect(chosen("Домен 3")).toHaveText("Максимальная");
  await expect(page.locator(".op-dom").filter({ hasText: "Домен 4" })).toContainText("Средняя");
  // Схемы остались сверху и только поясняют: выбирают кнопками, и кнопка стоит под своей схемой
  await expect(page.getByRole("radiogroup", { name: LABEL })).toHaveCount(3);
  const pictures = page.getByRole("main").getByRole("list").getByRole("listitem");
  await expect(pictures).toHaveCount(3);
  for (const [i, name] of ["Отсутствует", "Средняя", "Максимальная"].entries()) {
    const picture = await pictures.nth(i).boundingBox();
    const button = await domainRow(page, "Домен 1").getByRole("radio", { name }).boundingBox();
    if (!picture || !button) throw new Error(`«${name}» нет на экране`);
    const middle = button.x + button.width / 2;
    expect(middle, name).toBeGreaterThan(picture.x);
    expect(middle, name).toBeLessThan(picture.x + picture.width);
  }

  const top = await topOf(page, "Время на реакцию");
  await domainRow(page, "Домен 2").getByRole("radio", { name: "Отсутствует" }).click();
  await expect(domainRow(page, "Домен 2")).toContainText("изменено");
  await expect(domainRow(page, "Домен 1")).not.toContainText("изменено");
  expect(await topOf(page, "Время на реакцию"), "соседняя карточка стоит на месте").toBe(top);
  await applyOptions(page);
  expect(await levels(stand.url)).toEqual({
    "Домен 1": "none",
    "Домен 2": "none",
    "Домен 3": "max",
    "Домен 4": "medium",
  });

  // Правка сделала значения одинаковыми: строки стоят до «Применить», фокус остаётся на кнопке
  const same = page.getByRole("button", { name: "Всем доменам как в «Домен 1»" });
  await chosen("Домен 3").focus();
  await page.keyboard.press("ArrowRight");
  await expect(chosen("Домен 3")).toHaveText("Отсутствует");
  await expect(chosen("Домен 3")).toBeFocused();
  await expect(same).toBeDisabled();
  await expect(same).toHaveAttribute("title", "Другое значение осталось только у доменов, где его нельзя изменить");
  expect(await topOf(page, "Время на реакцию"), "соседняя карточка стоит на месте").toBe(top);
  await page.keyboard.press("ArrowLeft");
  await expect(chosen("Домен 3")).toHaveText("Максимальная");
  await expect(foot(page)).toBeHidden();

  await same.click();
  await expect(chosen("Домен 3")).toHaveText("Отсутствует");
  await expect(page.getByRole("radiogroup", { name: LABEL })).toHaveCount(3);
  await applyOptions(page);
  await expect(page.getByRole("radiogroup", { name: LABEL })).toHaveCount(1);
  await expect(level(page, "Отсутствует")).toBeChecked();
  expect((await levels(stand.url))["Домен 3"]).toBe("none");
});

test("правка ждёт, а человек выбрал один домен: уровень выбирают схемой, ссылки «Всем доменам как…» нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=alarm");
  await setLevel(stand.url, "Домен 1", "none");
  await domainRow(page, "Домен 2").getByRole("radio", { name: "Максимальная" }).click();
  await expect(domainRow(page, "Домен 2")).toContainText("изменено");

  await page.getByRole("button", { name: "Выбрать домен" }).click();
  await page.getByRole("menuitemradio", { name: "Домен 2" }).click();
  await expect(level(page, "Максимальная")).toBeChecked();
  await expect(page.locator("label").filter({ hasText: "Максимальная" })).toBeVisible();
  await expect(page.locator(".op-dom")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Всем доменам как в/ })).toHaveCount(0);
  await expect(rowOf(page, LABEL)).toContainText("изменено");
});

test("анимация идёт сразу; кнопка её останавливает и снова запускает", async ({ page, openApp }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openApp("#opt=alarm");
  await expect(level(page, "Средняя")).toBeVisible();
  await expect.poll(() => moving(page)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Остановить анимацию" }).click();
  await expect.poll(() => moving(page)).toBe(0);
  await page.getByRole("button", { name: "Показать анимацию" }).click();
  await expect.poll(() => moving(page)).toBeGreaterThan(0);
  await expect(foot(page), "анимация — не правка").toBeHidden();
});

test("система просит меньше движения: анимации и кнопки нет, выбор работает", async ({ page, openApp }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp("#opt=alarm");
  await level(page, "Отсутствует").check();
  await expect(foot(page)).toContainText(LABEL);
  expect(await moving(page)).toBe(0);
  await expect(page.getByRole("button", { name: "Остановить анимацию" })).toHaveCount(0);
});

test("менять домены нельзя: уровень виден, но не выбирается", async ({ page, openApp }) => {
  await page.route(/\/units\?/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: { kind: string }[] };
    const items = body.items.map((u) =>
      u.kind === "domain" ? { ...u, denied: [{ ability: "edit", feature: "SETTINGS_SETUP" }] } : u,
    );
    await route.fulfill({ response, json: { ...body, items } });
  });
  await openApp("#opt=alarm");
  await expect(level(page, "Средняя")).toBeChecked();
  for (const name of ["Отсутствует", "Средняя", "Максимальная"]) await expect(level(page, name)).toBeDisabled();
});

test("система не объявила поле: карточки «Индикация тревог» нет", async ({ page, openApp }) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      items: { kind: string; schema?: { properties?: Record<string, { properties?: Record<string, unknown> }> } }[];
    };
    for (const k of body.items)
      if (k.kind === "domain") delete k.schema?.properties?.["alarm"]?.properties?.["engagement"];
    await route.fulfill({ response, json: body });
  });
  await openApp("#opt=alarm");
  await expect(page.getByLabel("Время на реакцию")).toBeVisible();
  await expect(page.getByText("Индикация тревог")).toHaveCount(0);
  await expect(page.getByText(LABEL)).toHaveCount(0);
});
