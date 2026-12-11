import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";
import { main, target, withRules } from "./rules-stand.ts";

// Мелкие тупики «Автоматизация: условия запуска» (68cef2e5): письмо — «Тема» после Tab и строка оповещателя, поиск
// «хранилище», событие кассы, шаблоны, «Не запускались 30 дней», «следит за событиями» с числом, окно выбора устройств
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const onDomain = (event: string) => ({
  source: "unit",
  kinds: ["camera"],
  event,
  target: target([{ uid: DOMAIN, area: "domain" }]),
  match: {},
});
const NOTIFIER = "30000002-0000-4000-8000-000000000000";
// Камеры на связи: правило на них сервер «следит за событиями»
const ONLINE = ["30000121-0000-4000-8000-000000000000", "30000147-0000-4000-8000-000000000000"];
const ALARM = { type: "unitAction", action: "alarm", target: { ...target([]), fromEvent: true }, params: {} };
const MAIL = { source: "ntf", action: "email", to: "", subject: "" };
async function find(page: Page, list: Locator, q: string) {
  await list.click();
  await page.keyboard.type(q);
  await expect(page.getByText(/^Показано \d+ из \d+$/)).toBeVisible();
}
const found = (page: Page, name: RegExp) => page.locator(".cbx-o").filter({ hasText: name });

test("письмо: ввод в «Тема» после Tab из «Кому» не теряется", async ({ page, openApp, stand, ui }) => {
  await openApp();
  const name = "Тупики: письмо";
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain("motion")], steps: [MAIL] }], name);
  const to = main(page).getByRole("textbox", { name: "Кому", exact: true });
  await to.click();
  await page.keyboard.type("ops@example.com");
  await page.keyboard.press("Tab");
  const subject = main(page).getByRole("textbox", { name: "Тема", exact: true });
  await expect(subject).toBeFocused();
  // Старая перерисовывает правило после перехода фокуса: ввод во время перерисовки под нагрузкой теряет буквы
  // (docs/react-plan.md, раздел 10). Ждём её конца только в старой
  if (ui === "old") await page.waitForTimeout(500);
  await page.keyboard.type("Движение", { delay: 40 });
  await expect(to).toHaveValue("ops@example.com");
  await expect(subject).toHaveValue("Движение");
});

test("письмо: строка оповещателя говорит, уйдёт ли письмо, и открывает оповещатель", async ({
  page,
  openApp,
  stand,
}) => {
  // Старая берёт оповещатель из того, что прочитало дерево: сначала открываем его
  await openApp(`#node=${NOTIFIER}`);
  await expect(page.getByText("Email-оповещатель").first()).toBeVisible();
  const name = "Тупики: оповещатель";
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain("motion")], steps: [MAIL] }], name);
  await expect(
    main(page).getByText("Письмо уходит через «Email-оповещатель». Режим: облачный AxxonNet.", { exact: false }),
  ).toBeVisible();
  await main(page).getByRole("button", { name: "Открыть оповещатель" }).click();
  await expect(page).toHaveURL(new RegExp(NOTIFIER));
  await expect(page.getByRole("tab", { name: "Оборудование", selected: true })).toBeVisible();
});

test("поиск «хранилище» находит ошибку тома; событие кассы называет кассу", async ({ page, openApp, stand }) => {
  await openApp();
  const name = "Тупики: поиск событий";
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain("motion")] }], name);
  const events = main(page).getByRole("combobox", { name: "Добавить событие", exact: true });
  await find(page, events, "хранилище");
  await expect(found(page, /^Архив: ошибка тома/)).toBeVisible();
  await page.keyboard.press("Escape");
  await find(page, events, "касса");
  await expect(found(page, /^Касса или источник событий: текст/)).toBeVisible();
});

test("шаблоны «Поворотная камера в пресете — письмо» и «Ошибка тома — тревога»", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).first().click();
  await page.getByRole("button", { name: "Далее" }).click();
  await expect(page.getByText("Поворотная камера в пресете — письмо", { exact: true })).toBeVisible();
  await expect(page.getByText("Ошибка тома — тревога", { exact: true })).toBeVisible();
});

test("«Сервер: следит за событиями» называет число устройств событий — как «Состав»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const name = "Тупики: следит";
  const trigger = { ...onDomain("linecross"), target: target(ONLINE.map((uid) => ({ uid }))) };
  await withRules(page, stand.url, [{ name, triggers: [trigger], steps: [ALARM] }], name);
  const line = main(page).getByText(/^Сервер: следит за событиями\. Устройств в событиях правила: \d+\.$/);
  await expect(line).toBeVisible();
  const n = /: (\d+)\.$/.exec(await line.innerText())?.[1];
  expect(n).toBe(String(ONLINE.length));
  await expect(main(page).getByRole("button", { name: `Состав (${n})` })).toBeVisible();
});

test("«Не запускались 30 дней»: новое правило без запусков туда не идёт", async ({ page, openApp, stand }) => {
  await openApp();
  const name = "Тупики: новое без запусков";
  await withRules(page, stand.url, [{ name, triggers: [onDomain("tamper")], steps: [ALARM] }], name);
  await page.getByRole("button", { name: /Проверить все правила/ }).click();
  await expect(page.getByRole("row", { name: /^Не запускались 30 дней \(\d+\)$/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Запусков нет/ }).first()).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`^${name} Запусков нет`) })).toHaveCount(0);
});

test("окно выбора устройств: фокус в поиске, отметка не сдвигает список, чипы — под найденными", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const name = "Тупики: окно выбора";
  const trigger = { ...onDomain("motion"), target: target([{ uid: ONLINE[0] }]) };
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [trigger] }], name);
  await main(page)
    .getByRole("button", { name: /Ворота №1/ })
    .first()
    .click();
  const win = page.locator(".bbox-pick");
  // Фокус — в поле поиска сразу: ввод сразу после щелчка не теряется
  await page.keyboard.type("Главный");
  await expect(page.locator("input:focus")).toHaveValue("Главный");
  await page.keyboard.press("Backspace");
  const height = (await win.boundingBox())?.height;
  await page.keyboard.type("й");
  const hit = win.getByRole("checkbox", { name: /Главный вход/ }).first();
  await expect(hit).toBeVisible();
  const top = (await hit.boundingBox())?.y ?? 0;
  await hit.click();
  await expect(hit).toHaveAttribute("aria-checked", "true");
  expect((await hit.boundingBox())?.y).toBe(top);
  expect((await win.boundingBox())?.height).toBe(height);
  // Отдельно выбранные — под найденным
  const head = win.getByText("Выбрано отдельно", { exact: true });
  await expect(head).toBeVisible();
  expect((await head.boundingBox())?.y ?? 0).toBeGreaterThan(top);
});
