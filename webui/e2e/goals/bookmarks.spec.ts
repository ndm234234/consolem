import { expect, may, test } from "./goal.ts";
import { keepOptions, offline } from "./options-state.ts";
import { applyOptions, openPage } from "../options-plan.ts";

// Цель пользователя: «чтобы оператор помечал закладки своей категорией, а не писал каждый раз комментарий». Путь — «Опции» →
// «Закладки» → новая категория → «Применить» → камера → «Закладка» → категория → «Добавить». Итог на сервере: категория есть у
// домена камеры, прежние категории на месте, у закладки — id этой категории.
test("закладка со своей категорией вместо комментария", async ({ page, api, go }) => {
  await api.need("listUnits", "patchUnit", "createUnitBookmark", "listUnitBookmarks");
  interface Bookmarks {
    categories?: Record<string, { name: string }>;
  }
  const domains = (await api.units("implements=vms.domain.bookmarks/1")).filter(
    (d) => !offline(d) && may(d, "bookmarks"),
  );
  const cameras = await api.units("implements=vms.timeline/1");
  const camera = cameras.find((c) => c.status?.link !== "offline" && domains.some((d) => d.uid === c.domainId));
  const domain = domains.find((d) => d.uid === camera?.domainId);
  api.absent(!camera || !domain, "нет камеры с записью в домене, где можно задать категории закладок");
  if (!camera || !domain) return;
  await keepOptions(api, { domain: ["bookmarks.categories"] });
  const own = async () =>
    ((await api.unit(domain.uid)).properties["bookmarks"] as Bookmarks | undefined)?.categories ?? {};
  const before = await own();
  const name = api.mark("Причина");

  await go();
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await openPage(page, "Закладки");
  const main = page.getByRole("main");
  const choice = main.getByLabel("Категории домена");
  if (await choice.isVisible()) await choice.selectOption(domain.uid);
  await main.getByRole("textbox", { name: "Название новой категории" }).fill(name);
  await main.getByRole("button", { name: "Добавить категорию" }).click();
  await applyOptions(page);
  const now = await own();
  const id = Object.keys(now).find((key) => now[key]?.name === name) ?? "";
  expect(now, "новая категория есть, прежние на месте").toEqual({ ...before, [id]: { name } });

  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${camera.uid}&tab=view`);
  await main.getByRole("button", { name: "Закладка", exact: true }).click();
  // До семи категорий — кнопки, больше — список
  const chip = main.getByRole("group", { name: "Категории" }).getByRole("button", { name });
  const list = main.getByRole("combobox", { name: "Категории" });
  await expect(chip.or(list)).toBeVisible();
  if (await chip.isVisible()) await chip.click();
  else await list.selectOption({ label: name });
  await main.getByRole("button", { name: "Добавить", exact: true }).click();
  const marks = async () => api.all<{ note: string; categories?: string[] }>(`/units/${camera.uid}/bookmarks`);
  await expect.poll(async () => (await marks()).filter((m) => m.categories?.includes(id)).length).toBe(1);
  await expect(main.getByRole("listitem").filter({ hasText: name })).toBeVisible();
});
