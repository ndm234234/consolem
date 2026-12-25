import type { Locator, Page } from "@playwright/test";
import { applyPlan, expect, test, type Unit } from "./goal.ts";

// Цель пользователя: «эта камера теперь относится к другой папке — перетащить её туда мышью» (F373). Итог на сервере:
// камера в новой папке и только в ней, прежняя папка на месте.

test.use({ viewport: { width: 1440, height: 3000 } });

const middle = async (at: Locator) => {
  const box = await at.boundingBox();
  if (!box) throw new Error("строки нет на экране");
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
};
/** Тянут за имя: слева от него в строке флажок */
async function drag(page: Page, what: Locator, to: Locator) {
  await expect(what).toBeVisible();
  await expect(to).toBeVisible();
  await page.mouse.move(...(await middle(what)));
  await page.mouse.down();
  await page.mouse.move(...(await middle(to)), { steps: 8 });
  await page.mouse.up();
}

test("перенести камеру в другую папку мышью", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const folders = await api.units("kind=folder&limit=1000");
  const servers = await api.units("kind=server&limit=200");
  const isAlone = (name: string) => folders.filter((f) => f.name === name).length === 1;
  // Папка верхнего уровня: её строка видна сразу
  const other = (cam: Unit) =>
    folders.find((f) => f.uid !== cam.folders?.[0] && f.domainId === cam.domainId && !f.parentId && isAlone(f.name));
  // Сервер без связи правку камеры не примет
  const isOnline = (cam: Unit) => servers.find((s) => s.uid === cam.properties["serverId"])?.status?.link === "online";
  const cam = await api.pick("camera", (u) => u.folders?.length === 1 && isOnline(u) && !!other(u));
  const [from = ""] = cam.folders ?? [];
  const to = other(cam);
  if (!to) return;
  await api.keepFolders(cam.uid);

  await go(`#node=${encodeURIComponent(cam.uid)}`);
  const row = page.getByRole("treeitem", { selected: true }).getByText(cam.name);
  await drag(page, row, page.getByRole("treeitem").getByText(to.name, { exact: true }));
  expect(await applyPlan(page), "перенос попал в план").toBe(true);

  await expect
    .poll(async () => (await api.unit(cam.uid)).folders ?? [], { message: "папки камеры на сервере" })
    .toEqual([to.uid]);
  const inside = (folder: string) => api.units(`folderId=${encodeURIComponent(folder)}&limit=200`);
  expect((await inside(to.uid)).map((u) => u.uid)).toContain(cam.uid);
  expect((await inside(from)).map((u) => u.uid)).not.toContain(cam.uid);
  await go(`#node=${encodeURIComponent(to.uid)}`);
  await expect(page.getByRole("main"), "карточка папки показывает камеру").toContainText(cam.name);
});

// Цель пользователя: «положить папку в другую папку, а потом вернуть, как было» (F373). До «Применить» сервер ничего не
// меняет. После — папка внутри другой, после отмены — снова в корне домена, её камеры всё время при ней.
test("перенести папку в папку мышью и вернуть", async ({ page, api, go }) => {
  await api.need("moveUnit");
  const folders = await api.units("kind=folder&limit=1000");
  const top = folders.filter((f) => !f.parentId && folders.filter((x) => x.name === f.name).length === 1);
  const what = top.find((f) => top.some((x) => x !== f && x.domainId === f.domainId));
  const to = top.find((f) => f !== what && f.domainId === what?.domainId);
  api.absent(!what || !to, "в домене нет двух папок верхнего уровня");
  if (!what || !to) return;
  const parent = async () => (await api.unit(what.uid)).parentId;
  const inside = async () => (await api.units(`folderId=${encodeURIComponent(what.uid)}&limit=200`)).map((u) => u.uid);
  const was = await inside();
  api.undo("вернуть папку в корень домена", async () => {
    const { parentId, version } = await api.unit(what.uid);
    if (!parentId) return;
    const headers = { "If-Match": `"${version}"` };
    await api.send("POST", `/units/${encodeURIComponent(what.uid)}/move`, { parentId: null }, headers);
  });

  await go(`#node=${encodeURIComponent(what.uid)}`);
  const row = page.getByRole("treeitem", { selected: true }).getByText(what.name);
  await drag(page, row, page.getByRole("treeitem").getByText(to.name, { exact: true }));
  await expect(page.getByRole("button", { name: /^Показать план/ })).toBeVisible();
  expect(await parent(), "до «Применить» папка на сервере на месте").toBeNull();
  expect(await applyPlan(page), "перенос попал в план").toBe(true);
  await expect.poll(parent, { message: "папка внутри другой на сервере" }).toBe(to.uid);
  expect(await inside()).toEqual(was);

  const done = page.getByRole("status").filter({ hasText: /^Применено: / });
  await done.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect.poll(parent, { message: "папка снова в корне домена" }).toBeNull();
  expect(await inside()).toEqual(was);
});
