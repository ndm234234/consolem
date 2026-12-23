import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const OFFICE = "20000001-0000-4000-8000-000000000000";

interface Row {
  uid: string;
  name: string;
  kind: string;
  parentId: string | null;
  properties: Record<string, unknown>;
}

test("видеокарта: строка под сервером, загрузка, камеры и их детекторы", async ({ page, openApp, stand }) => {
  await openApp(`#node=gpu:${OFFICE}`);
  const tree = page.getByRole("tree");
  await expect(tree.getByRole("treeitem", { name: "NVIDIA RTX A2000" })).toHaveAttribute("aria-selected", "true");
  const main = page.getByRole("main");
  await expect(main.getByLabel("Модель")).toHaveValue("NVIDIA RTX A2000");
  await expect(main.getByLabel("Память")).toHaveValue("12 ГБ");
  await expect(main.getByText("38%")).toBeVisible();

  // Детекторы камеры считает её сервер; встроенные — сама камера
  const all = ((await (await fetch(`${stand.url}/units?limit=1000`)).json()) as { items: Row[] }).items;
  const parking = all.find((u) => u.name === "Парковка" && u.kind === "camera");
  const own = all.filter((u) => u.kind === "det" && u.parentId === parking?.uid && u.properties["builtin"] !== true);
  expect(own.length).toBeGreaterThan(0);
  const search = main.getByPlaceholder("Камера или детектор…");
  await search.fill("штрихкод");
  const rows = main.locator(".it");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Парковка");
  for (const { name } of own) await expect(rows).toContainText(name);
  await expect(rows).not.toContainText("встроенное");
  await rows.click();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Парковка");
  await expect(main.getByRole("link", { name: /Штрихкод/ })).toBeVisible();
});

test("видеокарта: сервер без связи её не показывает", async ({ page, openApp }) => {
  let offline = false;
  await page.route(/\/units\?/, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { items?: (Row & { status?: { link?: string } })[] };
    for (const u of body.items ?? []) if (offline && u.uid === OFFICE && u.status) u.status.link = "offline";
    await route.fulfill({ response: answer, json: body });
  });
  await openApp(`#node=gpu:${OFFICE}`);
  const tree = page.getByRole("tree");
  const gpu = tree.getByRole("treeitem", { name: "NVIDIA RTX A2000" });
  await expect(gpu).toBeVisible();
  // Сосед видеокарты по ветке: пока он в дереве, ветка сервера открыта
  const inside = tree.getByRole("treeitem", { name: /«Хранилище — Офис»/ });
  await inside.locator(".nm").click();
  await expect(inside).toHaveAttribute("aria-selected", "true");
  offline = true;
  await page.reload();
  await expect(inside).toBeVisible();
  await expect(gpu).toHaveCount(0);
});
