import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const id = (n: string) => `${n}-0000-4000-8000-000000000000`;

test("«Добавить службу» с карточки службы: мастер, черновик в доке, создание", async ({ page, openApp }) => {
  await openApp(`#node=${id("30000002")}`);
  await page.locator("main").getByRole("button", { name: "Добавить службу" }).click();
  const wizard = page.getByRole("dialog", { name: "Добавить службу" });
  await wizard.getByRole("button", { name: /^SMS-оповещатель/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByLabel("Имя", { exact: true }).fill("SMS — смена 3");
  await wizard
    .getByRole("button", { name: /^Закрыть/ })
    .first()
    .click();
  await expect(wizard).toBeHidden();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(wizard.getByLabel("Имя", { exact: true })).toHaveValue("SMS — смена 3");
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/units");
  await wizard.getByRole("button", { name: "Добавить", exact: true }).click();
  expect((await sent).postDataJSON()).toMatchObject({ items: [{ kind: "sms", name: "SMS — смена 3" }] });
  await expect(wizard).toBeHidden();
});

test("выключатель службы: «Выключен» сразу, до применения", async ({ page, openApp }) => {
  await openApp(`#node=${id("30000002")}`);
  await page.getByRole("switch").first().click();
  await expect(page.locator("main .bd").first()).toHaveText(/^Выключен/);
});

test("ссылка «Все ключи» меняет домен опций на домен карточки", async ({ page, openApp }) => {
  await openApp(`#node=${id("10000002")}&tab=lic`);
  await page
    .locator("main")
    .getByRole("button", { name: /^Все ключи/ })
    .click();
  await expect(page.locator("main")).toContainText("Ключи: 1 · Домен 2");
});
