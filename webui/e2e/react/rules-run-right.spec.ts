import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Ручной запуск правила — только с правом macro FULL на правило (контракт 0.79.0, запрос ngp 154757Z).
// В наборе demo у роли «Охрана» (olga) права на правила нет; у «Администратора» оно есть всегда.
test.use({ ui: "new" });

const RULE = "Вопрос оператору: проверка";

async function actAs(page: Page, url: string, login: string) {
  const res = await fetch(`${url}/test/act-as`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login }),
  });
  if (!res.ok) throw new Error(`act-as ${login}: ${res.status} ${await res.text()}`);
  await page.reload();
}
/** Роль «Охрана» получает функции — их раздел виден и не администратору. */
async function giveGuard(url: string, feat: readonly string[], ur = "NO") {
  const { version, roles } = (await (await fetch(`${url}/access`)).json()) as {
    version: string;
    roles: { id: string; name: string; global: { feat: string[] }; spread?: unknown }[];
  };
  const row = roles.find((r) => r.name === "Охрана");
  if (!row) throw new Error("нет роли «Охрана»");
  const value = { ...row, global: { ...row.global, ur, feat: [...row.global.feat, ...feat] } };
  delete value.spread;
  const res = await fetch(`${url}/access/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version,
      changes: [{ kind: "role", id: row.id, op: "set", value }],
      history: [],
      cellHistory: [],
    }),
  });
  if (!res.ok) throw new Error(`права роли: ${res.status} ${await res.text()}`);
}

const openRule = async (page: Page) => {
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("treeitem", { name: RULE }).click();
  await expect(page.getByRole("heading", { name: RULE })).toBeVisible();
};
const runButton = (page: Page) => page.getByRole("button", { name: "Запустить сейчас" });

test("без права на правило кнопки «Запустить сейчас» нет, с правом — есть", async ({ page, openApp, stand }) => {
  await openApp();
  await giveGuard(stand.url, ["PROGRAMMING_SETUP"]);
  await actAs(page, stand.url, "olga");
  await openRule(page);
  // Пробный запуск действий не выполняет и права на правило не требует
  await expect(page.getByRole("button", { name: "Пробный запуск…" })).toBeVisible();
  await expect(runButton(page)).toHaveCount(0);

  await openApp();
  await openRule(page);
  await expect(runButton(page)).toBeVisible();
});

test("права не прочитать — кнопка есть, отказ сервера назван правом на правило", async ({ page, openApp, stand }) => {
  // Система не отдаёт перечень пользователей: консоль не знает права и оставляет решение серверу
  await page.route(/\/access\/users(\?|$)/, (route) =>
    route.fulfill({ status: 404, json: { code: "NO_ROUTE", message: "" } }),
  );
  await openApp();
  await giveGuard(stand.url, ["PROGRAMMING_SETUP"]);
  await actAs(page, stand.url, "olga");
  await openRule(page);
  await runButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "Запустить", exact: true }).click();
  await expect(
    page.getByText(
      "Нет права запускать это правило вручную. Право даёт роль с уровнем «Запуск разрешён» на это правило",
    ),
  ).toBeVisible();
});
