import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// docs/react-decisions.md, «Сверка 2026-12-12», С-2: вторая операция, пока идёт первая

const DET = "30000016-0000-4000-8000-000000000000"; // детектор камеры «Главный вход»: дерево раскрыто до неё

const main = (page: Page) => page.locator("main");

test("С-2. Пока идёт групповая операция, вторую консоль не начинает", async ({ page, stand, ui }) => {
  // Часы стоят: первая операция не кончится, пока сценарий пробует вторую
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: true }),
  });
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/operations") posts.push(r.url());
  });
  const open = (hash: string) =>
    page.goto(`${stand.url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}${hash}`);
  await open(`#node=${DET}`);

  await test.step("первая операция: выборка двух камер, имя пользователя", async () => {
    const tree = page.locator("#tree");
    await tree.getByText("1. Главный вход", { exact: true }).first().click();
    await tree
      .getByText("2a. Запасной вход", { exact: true })
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    // В старой у поля нет подписи: поле — следующее за словами
    await page
      .getByLabel("Имя пользователя")
      .or(page.getByText("Имя пользователя", { exact: true }).locator("xpath=following::input[1]"))
      .first()
      .fill("guard");
    await page.getByRole("button", { name: "Показать план (1)" }).click();
    await page.getByRole("button", { name: /^Применить \(\d+\)$/ }).click();
    await expect.poll(() => posts.length).toBe(1);
    // Окно плана закрывает ответ сервера, не запрос: пока оно открыто, Escape — его, и отметки в дереве остаются
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  // Другая камера: операция её не меняет
  await page.locator("#tree").press("Escape");
  await page.getByPlaceholder("Имя, IP, раздел, настройка…").fill("Склад офиса");
  await page.getByText("16. Склад офиса", { exact: true }).first().click();
  const card = main(page);
  await expect(card.getByRole("button", { name: "Подключение", exact: true })).toBeVisible();

  await test.step("копия настроек камеры — отказ до окна", async () => {
    await card.getByRole("button", { name: "Применить к другим…" }).click();
    await expect(page.getByText("Групповая операция ещё не закончена. Подождать её конца").first()).toBeVisible();
    await expect(page.getByText(/Применить настройки «.*» к другим камерам/)).toHaveCount(0);
  });

  await test.step("правка камеры: «Показать план» выключена", async () => {
    await card.getByRole("button", { name: "Убрать" }).first().click();
    await expect(page.getByRole("button", { name: /^Показать план/ })).toBeDisabled();
    expect(posts).toHaveLength(1);
  });
});
