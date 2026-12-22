import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
/** Обычная камера: правка применяется сразу */
const PLAIN = { uid: "30000013-0000-4000-8000-000000000000", name: "Главный вход" };
/** Камера за NAT: сервер принимает правку, а применяет через минуту своих часов */
const NAT = { uid: "30000041-0000-4000-8000-000000000000", name: "Запасной вход" };
/** Лицензия превышена: включить сервер откажет */
const REFUSED = { uid: "30000200-0000-4000-8000-000000000000", name: "Выезд" };
const LATER = "Сервер принял изменение и применит его позже";

interface Fixed {
  uid: string;
  properties: object;
  status?: { observed?: object };
}
async function post(url: string, body: object) {
  const headers = { "Content-Type": "application/json" };
  expect((await fetch(url, { method: "POST", headers, body: JSON.stringify(body) })).ok).toBe(true);
}
/** Три выключенные камеры в одной папке. */
async function open(page: Page, url: string) {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { units } = JSON.parse(readFileSync(file, "utf8")) as { units: Fixed[] };
  const own = [PLAIN, NAT, REFUSED].map((x) => x.uid);
  const fixturePatch = {
    units: units.map((u) => {
      if (!own.includes(u.uid)) return u;
      const observed = {
        ...u.status?.observed,
        disabledByRuleId: undefined,
        disabledByRuleAt: undefined,
        ...(u.uid === NAT.uid && { direct: false }),
        ...(u.uid === REFUSED.uid && { licenseExceeded: true }),
      };
      return { ...u, properties: { ...u.properties, enabled: false }, status: { ...u.status, observed } };
    }),
  };
  await post(`${url}/test/reset`, { fixture: "demo", freezeClock: false, fixturePatch });
  await page.goto(`${url}/webui/dist/e2e/index.html#node=${PLAIN.uid}&tab=gen`);
}
/** Включить выбранные камеры одной операцией. */
async function enable(page: Page, names: string[]) {
  for (const name of names)
    await page
      .getByRole("checkbox", { name: `Отметить «${name}»` })
      .first()
      .click();
  await page.getByRole("button", { name: "Включить", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
}

test("смешанная операция: применено, принято и не удалось — три числа; принятое потом становится применённым", async ({
  page,
  stand,
}) => {
  await open(page, stand.url);
  await enable(page, [PLAIN.name, NAT.name, REFUSED.name]);
  const report = page.getByRole("dialog", { name: /^Отчёт/ });
  await expect(report).toHaveAccessibleName(/применено 1 · принято 1 · не удалось 1$/, { timeout: 20_000 });
  await report.getByRole("button", { name: /^Все/ }).click();
  const row = (name: string) => report.getByRole("row").filter({ hasText: name });
  await expect(row(PLAIN.name)).toContainText("применено");
  await expect(row(NAT.name)).toContainText("принято");
  await expect(row(NAT.name)).toContainText(LATER);
  await expect(row(REFUSED.name)).toContainText("не применено");
  await expect(report.getByRole("button", { name: "Повторить неудачные (1)" })).toBeVisible();
  // Повтор — о неудачном; принятое в нём ждёт дальше
  await report.getByRole("button", { name: "Повторить неудачные (1)" }).click();
  await expect(report).toHaveAccessibleName(/повтор: применено 0 · принято 1 · не удалось 1$/, { timeout: 20_000 });
  await report.getByRole("button", { name: /^Все/ }).click();
  await expect(row(NAT.name)).toContainText(LATER);
  await post(`${stand.url}/test/clock`, { advanceSec: 61 });
  await expect(report).toHaveAccessibleName(/применено 1 · не удалось 1$/);
  await expect(row(NAT.name)).not.toContainText(/принят|принял/);
});

test("сервер всё принял: уведомление, шапка, карточка и «Операции» не говорят о неудаче", async ({ page, stand }) => {
  await open(page, stand.url);
  // Одна галочка — это карточка: операция над выборкой начинается с двух
  await enable(page, [PLAIN.name, NAT.name]);
  await expect(page.getByText(/^Применено: .* · 1\. Сервер принял 1 изменение и применит его позже$/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const status = page.locator("#hdStatus .rs-btn");
  await expect(status).toContainText("1 принято · Отчёт");
  await expect(status).not.toHaveClass(/bad/);
  await status.click();
  await expect(page.getByRole("dialog", { name: /применено 1 · принято 1$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Повторить неудачные/ })).toHaveCount(0);
  await page.getByRole("dialog").getByRole("row").filter({ hasText: NAT.name }).getByRole("button").click();
  await expect(page.locator(".nt").getByText(LATER)).toBeVisible();
  await page.locator(".rail").getByText("Журнал").click();
  await page.getByRole("button", { name: "Операции" }).click();
  await expect(page.getByRole("cell", { name: "1 · принято 1", exact: true })).toBeVisible();
  await expect(page.getByText(/не выполнено/)).toHaveCount(0);
  await post(`${stand.url}/test/clock`, { advanceSec: 61 });
  await expect(status).toContainText(/^Готово\s*Отчёт$/);
});

test("отказ остаётся отказом: «не удалось», без слова «принято»", async ({ page, stand }) => {
  await open(page, stand.url);
  await enable(page, [PLAIN.name, REFUSED.name]);
  const report = page.getByRole("dialog", { name: /^Отчёт/ });
  await expect(report).toHaveAccessibleName(/применено 1 · не удалось 1$/, { timeout: 20_000 });
  await expect(report).not.toContainText(/принято/i);
  await expect(page.locator("#hdStatus .rs-btn")).toContainText("1 не ок · Отчёт");
});
