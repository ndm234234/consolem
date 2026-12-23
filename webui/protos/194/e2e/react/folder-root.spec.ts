import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const SUB = "40000002-0000-4000-8000-000000000000";
const PARENT = "40000001-0000-4000-8000-000000000000";

test("папка: перенос в корень домена шлёт move: null, «Отменить» возвращает", async ({ page, openApp, stand }) => {
  const moves: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/operations")) moves.push(r.postDataJSON());
  });
  const parentOf = async () =>
    ((await (await fetch(`${stand.url}/units/${SUB}`)).json()) as { parentId: string | null }).parentId;
  await openApp(`#node=${SUB}&tab=gen`);
  await page.getByRole("treeitem", { name: "Главное здание" }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переместить папку…" }).click();
  await page.getByText("В корень домена «Домен 1»").click();
  await expect.poll(parentOf).toBeNull();
  expect(moves[0]).toMatchObject({ items: [{ uid: SUB, move: null }] });

  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(parentOf).toBe(PARENT);
  expect(moves[1]).toMatchObject({ items: [{ uid: SUB, move: PARENT }] });
});
