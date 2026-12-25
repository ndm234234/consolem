import { applyPlan, expect, may, test, type Unit } from "./goal.ts";

// Цель пользователя: «завести вложенную папку, назвать её как надо и положить туда камеру» (встреча 2026-12-17:
// переименование вложенной папки ломалось). Итог на сервере: папка внутри папки, с новым именем, камера в ней; на экране
// камера видна в папке после перезагрузки.

test("вложенная папка: создать, переименовать, положить камеру", async ({ page, api, go }) => {
  await api.need("createUnits", "patchUnit", "deleteObjects");
  // Нет списка writable — имя решает возможность вида rename
  const renames = (await api.kinds()).find((k) => k.kind === "folder")?.capabilities?.includes("rename");
  const folder = await api.pick(
    "folder",
    (u) => !!u.domainId && (!!u.writable || !!renames) && may(u, "name"),
    "на сервере нет папки, которую можно переименовать (Unit.writable, rename)",
  );
  const cam = await api.pick("camera", (u) => u.domainId === folder.domainId && !u.parentId?.startsWith("unalloc:"));
  const folders = () => api.units(`kind=folder&domainId=${encodeURIComponent(folder.domainId ?? "")}&limit=1000`);
  // Уборка идёт с конца: сначала вернуть камере папки, потом удалить свою подпапку (её имя несёт метку цели)
  await api.removeNew(
    "свои папки",
    folders,
    (u) => u.uid,
    (u) => u.name.includes(api.tag),
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );
  await api.keepFolders(cam.uid);

  // 1. Подпапка из карточки папки
  const first = api.mark("Папка");
  await go(`#node=${encodeURIComponent(folder.uid)}&tab=gen`);
  await page.getByRole("main").getByRole("button", { name: "Подпапка" }).click();
  await page.getByLabel("Имя новой папки").fill(first);
  await page.getByLabel("Имя новой папки").press("Enter");
  await expect(page.getByLabel("Имя новой папки")).toHaveCount(0);
  let sub: Unit | undefined;
  await expect
    .poll(async () => (sub = (await folders()).find((u) => u.name === first))?.parentId, {
      message: "подпапка на сервере",
    })
    .toBe(folder.uid);
  if (!sub) return;

  // 2. Переименовать её из дерева
  const name = api.mark("Вложенная");
  await go(`#node=${encodeURIComponent(sub.uid)}`);
  const row = page.getByRole("treeitem", { selected: true }).filter({ hasText: first });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переименовать", exact: true }).click();
  await page.getByRole("treeitem").getByRole("textbox").fill(name);
  await page.keyboard.press("Enter");
  expect(await applyPlan(page), "новое имя папки попало в план").toBe(true);
  await expect
    .poll(async () => (await api.unit(sub?.uid ?? "")).name, { message: "имя подпапки на сервере" })
    .toBe(name);

  // 3. Камеру — в неё, из меню строки камеры
  await go(`#node=${encodeURIComponent(cam.uid)}`);
  await page.getByRole("treeitem", { selected: true }).filter({ hasText: cam.name }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переместить в папку…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Найти папку" }).fill(name);
  await dialog.getByRole("menuitem").filter({ hasText: name }).first().click();
  await applyPlan(page);

  // Итог — о каждом звене: папка на месте и с именем, камера в ней
  await expect
    .poll(async () => (await api.unit(cam.uid)).folders ?? [], { message: "камера в подпапке" })
    .toContain(sub.uid);
  const now = await api.unit(sub.uid);
  expect({ parent: now.parentId, name: now.name }, "подпапка после переноса камеры").toEqual({
    parent: folder.uid,
    name,
  });
  const inside = await api.units(`folderId=${encodeURIComponent(sub.uid)}&limit=200`);
  expect(
    inside.map((u) => u.uid),
    "сервер отдаёт камеру в составе подпапки",
  ).toContain(cam.uid);
  await go(`#node=${encodeURIComponent(sub.uid)}`);
  await expect(page.getByRole("main"), "карточка подпапки показывает камеру").toContainText(cam.name);
});
