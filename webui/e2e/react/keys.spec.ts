import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const SERVER = "20000001-0000-4000-8000-000000000000";
const CAMERA = "30000013-0000-4000-8000-000000000000";
const row = (page: Page, name: string) => page.getByRole("treeitem", { name }).first();
const isOpen = (page: Page, name: string) => expect(row(page, name)).toHaveAttribute("aria-selected", "true");
const pick = (page: Page, name: string) => row(page, name).locator(".nm").click();
const backButton = (page: Page) => page.locator("header .hd-nav button").first();

test("клавиши дерева действуют сразу после загрузки и после щелчка по дереву", async ({ page, openApp }) => {
  await openApp();
  await isOpen(page, "Домен 1");
  // Стрелка ведёт к строке, которая видна сейчас: ждём, пока дерево прочитает папки домена
  await expect(row(page, "Входные группы")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await isOpen(page, "Входные группы");
  await pick(page, "Входные группы");
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Входные группы")).toHaveAttribute("aria-selected", "false");
  await page.keyboard.press("ArrowUp");
  await isOpen(page, "Входные группы");
  await page.keyboard.press("*");
  await expect(row(page, "Входные группы")).toHaveAttribute("aria-expanded", "true");
  await pick(page, "Домен 1");
  await page.keyboard.press("Control+ArrowLeft");
  await expect(row(page, "Входные группы")).toHaveAttribute("aria-expanded", "false");
  await isOpen(page, "Домен 1");
  await page.keyboard.press("/");
  await expect(page.locator("#gq")).toBeFocused();
  // В поле поиска стрелки ведут по списку «Недавние», а когда он закрыт — по дереву
  await page.keyboard.press("ArrowDown");
  await isOpen(page, "Домен 1");
});

test("стрелки дерева минуют строку, у которой нет карточки", async ({ page, openApp }) => {
  await openApp();
  await isOpen(page, "Домен 1");
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Хранилища/ })
    .first()
    .click();
  await expect(row(page, "Сетевые хранилища")).toBeVisible();
  // Стрелка ведёт к строке, которая видна сейчас: сервера ещё нет — она ушла бы к следующему домену
  await expect(row(page, "Центр/Сервер — Офис")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await isOpen(page, "Центр/Сервер — Офис");
});

test("в поле карточки клавиши дерева и F3 молчат", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=gen`);
  await page.locator("#gq").fill("вход");
  await expect(page.locator("#filtHint")).toContainText(/Найдено/);
  const name = page.locator("main .g input").first();
  await name.focus();
  await page.keyboard.press("F3");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("f/");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue(/f\/$/);
  await expect(page.locator("#filtHint")).not.toContainText("Результат");
});

test("вырезать и снять вырезку", async ({ page, openApp }) => {
  await openApp();
  await pick(page, "Инвентаризация");
  await page.keyboard.press("Control+x");
  await expect(page.getByText("Вырезано: «Инвентаризация». Выберите папку и нажмите Ctrl+V")).toBeVisible();
  await expect(page.locator("[data-cut]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-cut]")).toHaveCount(0);
});

test("после другого раздела поиск виден в поле; Esc по найденному снимает его", async ({ page, openApp }) => {
  await openApp();
  await page.locator("#gq").fill("sony");
  await expect(page.locator("#filtHint")).toContainText(/Найдено/);
  await page.locator(".rail").getByText("Журнал").click();
  await expect(page.getByRole("tree")).toHaveCount(0);
  await page.locator(".rail").getByText("Оборудование").click();
  await expect(page.locator("#gq")).toHaveValue("sony");
  await pick(page, "Sony");
  await page.keyboard.press("Escape");
  await expect(page.locator("#gq")).toHaveValue("");
  await isOpen(page, "Sony");
});

test("назад и вперёд: подсказка, недавние места, Alt+стрелки, домен", async ({ page, openApp }) => {
  await openApp();
  await isOpen(page, "Домен 1");
  await pick(page, "Инвентаризация");
  await isOpen(page, "Инвентаризация");
  await page.keyboard.press("Alt+ArrowLeft");
  await isOpen(page, "Домен 1");
  await page.keyboard.press("Alt+ArrowRight");
  await isOpen(page, "Инвентаризация");
  await backButton(page).hover();
  await expect(page.getByText("Назад: Оборудование › Домен 1")).toBeVisible();
  await backButton(page).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Оборудование › Домен 1" }).click();
  await isOpen(page, "Домен 1");

  const domain = page.locator("#domainBtn");
  await domain.click();
  await page.locator("#domainPop").getByText("Домен 2").first().click();
  await expect(domain).toContainText("Домен 2");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(domain).toContainText("Все домены");
});

test("прокрутка: «Назад» возвращает место, новая вкладка — сверху", async ({ page, openApp }) => {
  await page.setViewportSize({ width: 1366, height: 420 });
  await openApp();
  await isOpen(page, "Домен 1");
  const area = page.locator("main .sc");
  const top = () => page.evaluate<number>("document.querySelector('main .sc').scrollTop");
  await expect(area).toBeVisible();
  await expect
    .poll(() => page.evaluate<number>("(document.querySelector('main .sc').scrollTop = 80)").then(top))
    .toBe(80);
  // Плитка «Камеры» и другие — ссылки
  await area.locator("button.mc:visible").last().dispatchEvent("click");
  await expect.poll(() => top()).toBe(0);
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => top()).toBe(80);
  await page.locator("main .tab:visible").last().click();
  await expect.poll(() => top()).toBe(0);
});

test("значок неисправности говорит причину и что делать", async ({ page, openApp }) => {
  await openApp("#node=30000197-0000-4000-8000-000000000000&tab=gen");
  const fault = page.locator("#tree .n.on .n-err").first();
  await fault.hover();
  await expect(page.locator(".st-tip")).toBeVisible();
  await expect(page.locator(".st-tip")).not.toHaveText((await fault.getAttribute("aria-label")) ?? "");
});

test("выборка: Ctrl+щелчок берёт открытую папку, галочка — и саму папку, Esc открывает её", async ({
  page,
  openApp,
}) => {
  await openApp();
  await pick(page, "Входные группы");
  await isOpen(page, "Входные группы");
  await row(page, "Видеоаналитика")
    .locator(".nm")
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator("main")).toContainText("2 папки");
  await page.keyboard.press("Escape");
  await isOpen(page, "Видеоаналитика");
  await row(page, "Входные группы").hover();
  await row(page, "Входные группы").locator(".n-chk").click();
  await expect(page.locator("main")).toContainText("12 объектов");
  await row(page, "Входные группы").locator(".nm").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Удалить… (12)" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await isOpen(page, "Входные группы");
});

// И-125: щёлкнули серое поле и нажали стрелку — консоль открывала соседний объект
test("щёлкнули в карточке: стрелки её не закрывают, а после щелчка по дереву снова ведут по нему", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const opened = page.getByRole("treeitem", { selected: true });
  await expect(opened).toContainText("Главный вход");
  // Как обычно: камеру открыли щелчком в дереве
  await opened.locator(".nm").click();
  // Серое поле щелчка не берёт: обычный click() ждал бы, пока оно откроется
  const closed = page.getByRole("main").getByLabel("ID", { exact: true });
  await expect(closed).toBeDisabled();
  await closed.scrollIntoViewIfNeeded();
  const box = await closed.boundingBox();
  if (!box) throw new Error("закрытого поля нет");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  for (const key of ["ArrowDown", "ArrowUp", "ArrowUp", "ArrowRight", "ArrowLeft"]) {
    await page.keyboard.press(key);
    await expect(opened).toContainText("Главный вход");
  }
  await opened.locator(".nm").click();
  await page.keyboard.press("ArrowDown");
  await expect(opened).not.toContainText("Главный вход");
});
