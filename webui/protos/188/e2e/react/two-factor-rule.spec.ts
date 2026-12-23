import type { Page } from "@playwright/test";
import { applyOptions } from "../options-plan.ts";
import { clickApply, expect, test } from "../stand.ts";

// Прототип 174: требование 2FA у роли и пользователя, «Всем пользователям» в политике входа, 2FA в списке
test.use({ ui: "new" });

interface Role {
  id: string;
  name: string;
  twoFactorRequired?: boolean;
}
interface User {
  id: string;
  login: string;
  roleIds: string[];
  twoFactorEnabled?: boolean;
  twoFactorRule?: string;
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const roleOf = async (url: string, name: string) =>
  (await read<{ roles: Role[] }>(`${url}/access`)).roles.find((r) => r.name === name);
const userOf = async (url: string, login: string) =>
  (await read<{ items: User[] }>(`${url}/access/users?limit=1000`)).items.find((u) => u.login === login);

const main = (page: Page) => page.locator("main");
const open = async (page: Page, name: string) => {
  await page.getByRole("tab", { name: "Права", exact: true }).first().click();
  await page.getByRole("tree", { name: "Права" }).getByRole("treeitem").filter({ hasText: name }).first().click();
};
const apply = async (page: Page, line: string) => {
  await page.getByRole("button", { name: "Применить…" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText(line);
  await clickApply(plan.getByRole("button", { name: "Применить", exact: true }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
};
const rows = (page: Page) =>
  main(page)
    .getByRole("row")
    .filter({ has: page.getByRole("cell") });

test("роль требует 2FA: план называет и тех, кто получит QR-код; после перезагрузки требование на месте", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await open(page, "Только просмотр");
  const toggle = main(page).getByRole("switch", { name: "Требовать 2FA у пользователей роли" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(main(page)).toContainText("В плане");
  // План и карточка роли считают одних и тех же людей, выключенных тоже
  const waiting = await main(page)
    .getByRole("button", { name: /^Ждут настройки: \d+$/ })
    .innerText();
  await page.getByRole("button", { name: "Применить…" }).click();
  await expect(page.getByRole("dialog")).toContainText(`${waiting.replace(/\D/g, "")} пользовател`);
  await page.keyboard.press("Escape");
  await apply(page, "Роль «Только просмотр»: требовать 2FA");
  await expect.poll(async () => (await roleOf(stand.url, "Только просмотр"))?.twoFactorRequired).toBe(true);
  await page.reload();
  await open(page, "Только просмотр");
  await expect(toggle).toBeChecked();
  // Число «Ждут настройки» ведёт в список с тем же отбором
  const wait = main(page).getByRole("button", { name: /^Ждут настройки: \d+$/ });
  const n = Number((await wait.innerText()).replace(/\D/g, ""));
  expect(n).toBeGreaterThan(0);
  await wait.click();
  await expect(rows(page)).toHaveCount(Math.min(n, 10));
  await expect(rows(page).first()).toContainText("Ждёт настройки");
});

test("пользователь: «Не требовать» отменяет требование роли; своё требование изменить нельзя", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await open(page, "Только просмотр");
  await main(page).getByRole("switch", { name: "Требовать 2FA у пользователей роли" }).click();
  await apply(page, "требовать 2FA");
  const role = await roleOf(stand.url, "Только просмотр");
  const one = (await read<{ items: User[] }>(`${stand.url}/access/users?limit=1000`)).items.find(
    (u) => u.roleIds.length === 1 && u.roleIds[0] === role?.id && !u.twoFactorEnabled,
  );
  if (!one) throw new Error("нет пользователя только с ролью «Только просмотр»");
  await open(page, "Пользователи");
  await main(page).getByPlaceholder("Поиск по логину").fill(one.login);
  await main(page).getByRole("button", { name: one.login, exact: true }).click();
  const rule = main(page).getByLabel("Требование");
  await expect(rule).toHaveValue("");
  await expect(main(page)).toContainText("Ждёт настройки");
  await rule.selectOption({ label: "Не требовать" });
  await apply(page, `Пользователь ${one.login}: не требовать 2FA, даже если её требует роль`);
  await expect.poll(async () => (await userOf(stand.url, one.login))?.twoFactorRule).toBe("exempt");
  await page.reload();
  await open(page, "Пользователи");
  await main(page).getByPlaceholder("Поиск по логину").fill(one.login);
  await expect(rows(page).first()).toContainText("Освобождён");
  // Своя карточка: требование не меняется
  await main(page).getByPlaceholder("Поиск по логину").fill("root");
  await main(page).getByRole("button", { name: "root", exact: true }).click();
  await expect(main(page).getByLabel("Требование")).toBeDisabled();
});

test("список: столбец 2FA и отбор под воронкой «Включена»", async ({ page, openApp, stand }) => {
  await openApp();
  await open(page, "Пользователи");
  await expect(main(page).getByRole("columnheader", { name: "2FA" })).toBeVisible();
  await main(page).getByRole("button", { name: "Фильтр списка" }).click();
  await main(page)
    .getByRole("group", { name: "2FA" })
    .getByRole("button", { name: /^Включена/ })
    .click();
  const on = (await read<{ items: User[] }>(`${stand.url}/access/users?limit=1000`)).items.filter(
    (u) => u.twoFactorEnabled,
  );
  await expect(rows(page)).toHaveCount(on.length);
  for (const u of on) await expect(main(page).getByRole("button", { name: u.login, exact: true })).toBeVisible();
  await expect(main(page)).toContainText("2FA: включена");
});

test("«Всем пользователям» в политике входа пишет twoFactorAll вместе с twoFactor: admins", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  await page.getByLabel("Двухфакторная аутентификация (2FA)").selectOption({ label: "Всем пользователям" });
  await applyOptions(page);
  await expect
    .poll(async () => {
      const p = await read<{ twoFactor: string; twoFactorAll: boolean }>(`${stand.url}/access/policy`);
      return [p.twoFactor, p.twoFactorAll];
    })
    .toEqual(["admins", true]);
  await page.reload();
  await expect(page.getByLabel("Двухфакторная аутентификация (2FA)")).toHaveValue("all");
  await page.getByLabel("Двухфакторная аутентификация (2FA)").selectOption({ label: "По ролям и пользователям" });
  await applyOptions(page);
  await expect
    .poll(async () => {
      const p = await read<{ twoFactor: string; twoFactorAll: boolean }>(`${stand.url}/access/policy`);
      return [p.twoFactor, p.twoFactorAll];
    })
    .toEqual(["off", false]);
});
