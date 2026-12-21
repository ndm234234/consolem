import { applyPlan, expect, test } from "./goal.ts";

// Цели пользователя из прохода за человека 2026-12-21: отметить хранилище цветом, увести видео тревог в другое хранилище,
// назвать карту памяти камеры. Итог — на сервере и в другом месте консоли.

test("хранилище: отметить цветом", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const kinds = (await api.kinds()).filter(
    (k) => k.implements?.includes("vms.archive/1") && k.schema?.properties?.["color"],
  );
  api.absent(!kinds.length, "у хранилищ нет цвета");
  const archive = (await api.units("implements=vms.archive/1&limit=200")).find(
    (u) => u.parentId && !u.writable && kinds.some((k) => k.kind === u.kind) && u.properties["color"] !== "#E5484D",
  );
  api.absent(!archive, "нет хранилища, у которого можно менять цвет");
  if (!archive) return;
  await api.keep(archive.uid, ["color"]);
  await go(`#node=${encodeURIComponent(archive.uid)}&tab=arch`);
  await page.getByRole("radio", { name: "Красный" }).click();
  expect(await applyPlan(page), "цвет попал в план").toBe(true);
  await expect
    .poll(async () => (await api.unit(archive.uid)).properties["color"], { message: "цвет на сервере" })
    .toBe("#E5484D");
});

test("камера: видео тревог — в другое её хранилище", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const extra = (u: { properties: Record<string, unknown> }) =>
    (u.properties["extraArchives"] as { archiveId: string }[] | null | undefined)?.[0]?.archiveId;
  const camera = await api.pick(
    "camera",
    (u) => !!u.properties["archiveId"] && !!extra(u) && !u.properties["alarmArchiveId"] && !u.writable,
  );
  await api.keep(camera.uid, ["alarmArchiveId"]);
  const target = await api.unit(extra(camera) ?? "");
  await go(`#node=${encodeURIComponent(camera.uid)}&tab=rec`);
  await page.getByRole("combobox", { name: "Архив тревог" }).selectOption(target.uid);
  expect(await applyPlan(page), "архив тревог попал в план").toBe(true);
  await expect
    .poll(async () => (await api.unit(camera.uid)).properties["alarmArchiveId"], { message: "архив тревог на сервере" })
    .toBe(target.uid);
});

test("встроенное хранилище камеры: дать имя", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const kind = (await api.kinds()).find((k) => k.kind === "storage");
  api.absent(!kind?.capabilities?.includes("rename"), "имя встроенного хранилища не меняется");
  const edge = await api.pick("storage", (u) => u.status?.link !== "offline");
  await api.keep(edge.uid);
  const name = api.mark("Карта");
  await go(`#node=${encodeURIComponent(edge.uid)}`);
  await page.getByRole("main").getByLabel("Имя", { exact: true }).fill(name);
  expect(await applyPlan(page), "имя попало в план").toBe(true);
  await expect.poll(async () => (await api.unit(edge.uid)).name, { message: "имя на сервере" }).toBe(name);
  await go(`#node=${encodeURIComponent(edge.uid)}`);
  await expect(page.getByRole("treeitem", { selected: true })).toContainText(name);
});
