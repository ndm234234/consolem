import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// «Поднять тревогу»: кто увидит тревогу — по ролям, с поиском (старая консоль, b1303afb)
const openRule = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  // В старой консоли у строки списка нет роли treeitem: строка — первое место с именем правила
  await page.getByText(name, { exact: true }).first().click();
};

test("«Поднять тревогу»: кто увидит тревогу — роли со счётом и поиск", async ({ page, openApp }) => {
  await openApp();
  await openRule(page, "Охрана входа ночью");
  const show = page.getByRole("button", { name: "Показать пользователей" });
  await show.click();
  await expect(page.getByRole("button", { name: "Скрыть пользователей" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/^Кто увидит тревогу — по ролям\./)).toBeVisible();

  const role = (name: string) => page.getByRole("button", { name: new RegExp(`^«${name}»`) });
  await test.step("роли со счётом, свёрнуты", async () => {
    for (const [name, n] of [
      ["Администратор", "3"],
      ["Охрана", "243"],
      ["Старший охраны", "1"],
      ["Только просмотр", "49"],
    ] as const) {
      await expect(role(name)).toHaveText(`«${name}» ${n}`);
      await expect(role(name)).toHaveAttribute("aria-expanded", "false");
    }
    await expect(page.getByText(/^У некоторых пользователей несколько ролей/)).toBeVisible();
    await expect(page.getByText("root — Администратор системы")).toBeHidden();
  });

  await test.step("роль раскрывается: имена", async () => {
    await role("Администратор").click();
    await expect(role("Администратор")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("admin — Сергей Волков")).toBeVisible();
    await expect(page.getByText("it.chief — Андрей Ковалёв")).toBeVisible();
  });

  const find = page.getByRole("searchbox", { name: "Найти пользователя" });
  await test.step("поиск: роли с совпадением раскрыты, пустые скрыты, итог", async () => {
    await find.fill("chief");
    await expect(page.getByText("Показано 2 из 295")).toBeVisible();
    await expect(role("Администратор")).toHaveText("«Администратор» 1 из 3");
    await expect(role("Старший охраны")).toHaveAttribute("aria-expanded", "true");
    await expect(role("Охрана")).toBeHidden();
    await expect(page.getByText("admin — Сергей Волков")).toBeHidden();
    await expect(page.locator("mark", { hasText: "chief" }).first()).toBeVisible();
    // При поиске роль сворачивают, следующая буква раскрывает снова
    await role("Старший охраны").click();
    await expect(role("Старший охраны")).toHaveAttribute("aria-expanded", "false");
    await find.fill("chief.");
    await expect(page.getByText("Показано 1 из 295")).toBeVisible();
    await expect(role("Старший охраны")).toHaveAttribute("aria-expanded", "true");
    await find.fill("chief");
  });

  await test.step("нет совпадений — ролей нет, итог 0", async () => {
    await find.fill("нет-такого-пользователя");
    await expect(page.getByText("Показано 0 из 295")).toBeVisible();
    await expect(role("Администратор")).toBeHidden();
  });

  await test.step("пустой запрос — роли как были: раскрыта только та, что раскрыли", async () => {
    await find.fill("");
    await expect(page.getByText(/^Показано/)).toHaveCount(0);
    await expect(role("Администратор")).toHaveAttribute("aria-expanded", "true");
    await expect(role("Охрана")).toHaveAttribute("aria-expanded", "false");
  });

  await test.step("«Скрыть пользователей» сворачивает список", async () => {
    await page.getByRole("button", { name: "Скрыть пользователей" }).click();
    await expect(show).toHaveAttribute("aria-expanded", "false");
  });
});
