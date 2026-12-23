import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";
import { main } from "./rules-stand.ts";

// Схема хода правила (прототип 161, 8af9b56b): «Список / Схема» в карточке, разборе запуска, пробном запуске и мастере;
// пробный запуск правила с удалённым устройством. По tests/ui-shema-pravila.js и ui-tupiki-pravil.js.
// Схема — вид по умолчанию, и правят на ней тоже (прототип 190): правка — e2e/react/rule-build.spec.ts
test.use({ look: "asIs" });
const NIGHT = "Охрана входа ночью";
const SIREN = "Сирена по двери";
const FENCE = "Тревога на периметре";
const GATE = "Открыть шлагбаум";
const SERVICE = "Обслуживание — выключить камеры входа";
const MONDAY = "Проверка сирены по понедельникам";

async function openRule(page: Page, name: string) {
  const section = page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация");
  await section.click();
  await page.getByText(name, { exact: true }).first().click();
  await expect(main(page).getByRole("heading", { name })).toBeVisible();
}
const look = (root: Locator, name: "Список" | "Схема") =>
  root.locator(".rch-seg button").filter({ hasText: new RegExp(`^${name}$`) });
const nodes = (root: Locator) => root.locator(".rch .rch-node");
const modal = (page: Page) => page.getByRole("dialog").or(page.locator("#bmodal.open"));
const tab = (page: Page, name: RegExp) => main(page).getByRole("tab", { name }).click();

test("карточка правила: схема показывает весь ход, узел открывает своё окно, «Список» — те же пункты", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRule(page, NIGHT);
  const card = main(page);
  await expect(card.locator(".rch-bar")).toContainText("Ход правила");
  await expect(look(card, "Схема")).toHaveClass(/\bon\b/);
  await expect(card.getByRole("combobox", { name: "Вид условия 1" })).toHaveCount(0);
  await expect(card.locator(".rch-box").first()).toContainText("Все события в пределах 30 с");
  await expect(card.locator(".rch-exits .rch-badge")).toHaveText([
    "если не выполнено",
    "если действует режим «Рабочее время»",
    "если пришло",
    "если не пришло",
  ]);
  await expect(card.locator(".rch-go")).toHaveText(["Пропустить запуск", "Пропустить запуск", "Ничего не делать"]);
  await expect(card.locator(".rch-tag")).toHaveCount(0);
  await nodes(card).filter({ hasText: "3Б.2" }).click();
  await expect(modal(page)).toContainText("Шаг 3Б.2");
  await page.keyboard.press("Escape");
  await expect(modal(page)).toHaveCount(0);
  // Прокрутилась страница, а не вся консоль: шапка на месте
  await expect(card.getByRole("heading", { name: NIGHT })).toBeInViewport();
  await look(card, "Список").click();
  await expect(nodes(card)).toHaveCount(0);
  await expect(card.getByRole("combobox", { name: "Вид пункта 3Б.2" })).toBeVisible();
});

test("неприменённая правка: метка «изменено» — только у своего пункта", async ({ page, openApp }) => {
  await openApp();
  await openRule(page, NIGHT);
  const card = main(page);
  await look(card, "Список").click();
  await card
    .getByLabel(/^Импульс/)
    .first()
    .fill("900");
  await look(card, "Схема").click();
  await expect(card.locator(".rch-tag")).toHaveText(["изменено"]);
  await expect(nodes(card).filter({ has: page.locator(".rch-tag") })).toContainText("900");
});

test("расписание, ручной запуск, ссылка на запускаемое правило, эскалация", async ({ page, openApp }) => {
  await openApp();
  const card = main(page);
  await openRule(page, MONDAY);
  await expect(nodes(card).first()).toContainText(/^По расписанию: /);
  await openRule(page, GATE);
  await expect(nodes(card).first()).toContainText(/^Вручную: /);
  await card.getByRole("button", { name: "Открыть правило" }).click();
  await expect(card.getByRole("heading", { name: SERVICE })).toBeVisible();
  await expect(card.locator(".rch")).toContainText("или запускает правило");
  await expect(card.locator(".rch")).toContainText(`«${GATE}»`);
  await openRule(page, SIREN);
  const escalation = card.locator(".rch-box").filter({ hasText: "если тревогу квитировали" }).last();
  await expect(escalation.locator(".rch-node")).toHaveCount(3);
  await expect(escalation).toContainText("Остановить эскалацию");
});

test("разбор запуска схемой: выполненное, отказ и пропущенная ветка", async ({ page, openApp }) => {
  await openApp();
  await openRule(page, FENCE);
  const card = main(page);
  await tab(page, /^Запуски/);
  await card.locator("tr.rl-fr").filter({ hasText: "Частично" }).first().click();
  // Разбор запуска открывается списком
  await expect(card.locator(".rch-run")).toHaveCount(0);
  await look(card, "Схема").click();
  const run = card.locator(".rch-run");
  await expect(run.locator(".rch-node.ok").first()).toBeVisible();
  await expect(run.locator(".rch-node.fail").first()).toBeVisible();
  await expect(run.locator(".rch-exits > li.skip").first()).toContainText("Пропущена");
});

test("удалённое устройство: пробный запуск доступен и называет шаг, запуск — нет", async ({ page, openApp }) => {
  await openApp();
  await openRule(page, FENCE);
  const card = main(page);
  const check = card.getByRole("button", { name: /^Пробный запуск/ });
  await expect(check).toBeEnabled();
  await expect(card.getByRole("button", { name: "Запустить сейчас" })).toBeDisabled();
  await expect(card.locator(".nt.err")).toContainText("«Пробный запуск» покажет, какие шаги не выполнятся");
  await expect(card.getByText("Сервер: отказано. Правило не запускается, пока ошибка не исправлена.")).toBeVisible();
  await expect(card.locator(".rch-node.bad")).toHaveCount(1);
  await check.click();
  await expect(modal(page)).toContainText("Шаги с ними не выполнятся");
  await modal(page).getByRole("button", { name: "Запустить пробно" }).click();
  await expect(modal(page)).toContainText("устройство удалено");
  await look(modal(page), "Схема").click();
  await expect(modal(page).locator(".rch-run")).toBeVisible();
});

test("мастер: схема выбранного шаблона, без переходов и ошибок", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).first().click();
  await page.getByRole("button", { name: "Далее" }).click();
  const preview = page.locator(".rch-prev");
  await expect(preview).toContainText("Правило пустое");
  await modal(page).getByText("Движение — запись", { exact: false }).first().click();
  await expect(preview.locator(".rch-node").nth(1)).toBeVisible();
  await expect(preview.locator("button")).toHaveCount(0);
  await expect(preview.locator(".bad")).toHaveCount(0);
  await expect(modal(page)).toContainText("сразу начнёт работать");
});

test("прямая ссылка на схему правила", async ({ page, openApp }) => {
  await openApp("#rule=70000001-0000-4000-8000-000000000000&view=scheme");
  await expect(main(page).getByRole("heading", { name: NIGHT })).toBeVisible();
  await expect(nodes(main(page)).first()).toBeVisible();
  await expect(main(page).locator(".rch-bar")).toBeInViewport();
  await expect(main(page).getByRole("heading", { name: NIGHT })).toBeInViewport();
});
