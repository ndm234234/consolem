import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const SUB = "40000002-0000-4000-8000-000000000000";
const PARENT = "40000001-0000-4000-8000-000000000000";

test("папка: перенос в корень домена ждёт в плане и уходит шагом move: null", async ({ page, openApp, stand }) => {
  const moves: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().split("?")[0]?.endsWith("/operations")) moves.push(r.postDataJSON());
  });
  const parentOf = async () =>
    ((await (await fetch(`${stand.url}/units/${SUB}`)).json()) as { parentId: string | null }).parentId;
  await openApp(`#node=${SUB}&tab=gen`);
  await page.getByRole("treeitem", { name: "Главное здание" }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переместить папку…" }).click();
  await page.getByText("В корень домена «Домен 1»").click();
  const row = page.getByRole("treeitem").filter({ hasText: "Главное здание" }).first();
  await expect(page.getByText("Перенос в корень домена ждёт в плане: папка «Главное здание»")).toBeVisible();
  await expect(row).toHaveAttribute("aria-level", "2");

  // До «Применить» сервер ничего не знает; «Отменить» убирает перенос из плана
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(row).toHaveAttribute("aria-level", "3");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  expect(moves).toEqual([]);
  expect(await parentOf()).toBe(PARENT);

  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переместить папку…" }).click();
  await page.getByText("В корень домена «Домен 1»").click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("row", { name: /Место папки/ })).toContainText("Офис на Тверской");
  await expect(plan.getByRole("row", { name: /Место папки/ })).toContainText("Корень домена");
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  await expect.poll(parentOf).toBeNull();
  expect(moves).toHaveLength(1);
  expect(moves[0]).toMatchObject({ items: [{ uid: SUB, move: null }] });
});
