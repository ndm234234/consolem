import { type Api, expect, test, type Unit, wait } from "./goal.ts";

// Цели на срезе «Детекторы»: человек ищет по виду, а папку берёт с «Оборудования». Числа и имена считаем по серверу.

/** Папки и их камеры — вместе с камерами подпапок. */
async function places(api: Api) {
  const [folders, cameras] = await Promise.all([
    api.units("kind=folder&limit=200"),
    api.units("implements=vms.camera/1&limit=200"),
  ]);
  return folders.map((folder) => {
    const own = new Set([folder.uid]);
    for (let size = 0; size < own.size;) {
      size = own.size;
      for (const f of folders) if (own.has(f.parentId ?? "")) own.add(f.uid);
    }
    return { folder, cameras: cameras.filter((c) => c.folders?.some((f) => own.has(f))) };
  });
}
const detectors = (api: Api) => api.units("implements=vms.detector/1&limit=200");

// Цель пользователя: «посмотрел входную группу, теперь скажи, сколько у нас всего детекторов движения и какие из тех,
// что в этой папке, без связи». Итог: числа и имена на экране — как на сервере.

test("детекторы движения: сколько всего и какие в открытой папке без связи", async ({ page, api, go }) => {
  const motion = (await detectors(api)).filter((d) => d.properties["detectorKind"] === "motion");
  const isLost = (d: Unit) => d.status?.link === "offline" && d.properties["enabled"] !== false;
  const place = (await places(api))
    .map(({ folder, cameras }) => {
      const uids = new Set(cameras.map((c) => c.uid));
      return { folder, own: motion.filter((d) => uids.has(d.parentId ?? "")) };
    })
    .find(({ own }) => own.length < motion.length && own.some(isLost) && !own.every(isLost));
  api.absent(!place, "нет папки, где часть детекторов движения без связи, а другие есть и вне её");
  if (!place) return;
  const { folder, own } = place;
  const lost = own.filter(isLost);

  await go(`#node=${encodeURIComponent(folder.uid)}&group=folder`);
  const main = page.getByRole("main");
  await expect(main.getByText(folder.name).first()).toBeVisible();
  await page
    .getByRole("button", { name: /^Детекторы/ })
    .first()
    .click();
  await page
    .getByRole("treeitem", { level: 1 })
    .filter({ has: page.getByText("Движение", { exact: true }) })
    .click();
  // Строка над списком называет и папку, и всё число
  const line = (n: number) => main.getByText(new RegExp(`^Показано ${String(n)} из ${String(motion.length)}: `));
  await expect(line(own.length)).toContainText(folder.name);

  await main.getByRole("button", { name: /^Фильтр списка/ }).click();
  await main.getByRole("button", { name: /^Нет сигнала/ }).click();
  await main.getByRole("button", { name: /^Фильтр списка/ }).click();
  await expect(line(lost.length)).toBeVisible();
  // Строка заголовка и по строке на детектор
  await expect(main.getByRole("row")).toHaveCount(lost.length + 1);
  for (const { name } of lost) await expect(main.getByRole("button", { name, exact: true })).toBeVisible();

  await main.getByRole("button", { name: "Сбросить фильтр" }).click();
  await expect(main.getByText(new RegExp(`^Показано: 1–\\d+ из ${String(motion.length)} `))).toBeVisible();
});

// Цель пользователя: «в здании детектор драки стоит на одной камере, поставь на остальные». Итог на сервере: на каждой
// камере папки ровно один такой детектор, на камерах других папок ничего не прибавилось.

test("детектор драки — на каждую камеру папки, где его ещё нет", async ({ page, api, go }) => {
  await api.need("createUnits", "deleteObjects");
  const fights = async () => (await detectors(api)).filter((d) => d.properties["analyticsKind"] === "fight");
  const was = (await fights()).map((d) => d.parentId);
  const off = new Set(
    (await api.units("implements=vms.server/1&limit=200"))
      .filter((s) => s.status?.link === "offline")
      .map((s) => s.uid),
  );
  // Камера без связи детектор примет, а сервер без связи — нет
  const ready = (c: Unit) => !off.has(String(c.properties["serverId"]));
  const place = (await places(api)).find(({ cameras }) => {
    const bare = cameras.filter((c) => !was.includes(c.uid));
    return bare.length > 1 && bare.length < cameras.length && cameras.length <= 20 && bare.every(ready);
  });
  api.absent(!place, "нет папки, где детектор драки стоит не на всех камерах");
  if (!place) return;
  const { folder, cameras } = place;
  const bare = cameras.filter((c) => !was.includes(c.uid)).map((c) => c.uid);
  await api.removeNew(
    "детекторы драки",
    fights,
    (d) => d.uid,
    (d) => bare.includes(d.parentId ?? ""),
    (fresh) => api.deleteObjects(fresh.map((d) => ({ id: d.uid, version: d.version }))),
  );

  await go(`#node=${encodeURIComponent(folder.uid)}&slice=det&group=folder`);
  const main = page.getByRole("main");
  await page
    .getByRole("treeitem", { level: 1 })
    .filter({ has: page.getByText("Детектор драки", { exact: true }) })
    .click();
  await main.getByRole("button", { name: "Добавить детекторы" }).click();
  // Вид и папку мастер взял из списка: остаются камеры, где такого ещё нет
  const wizard = page.getByRole("dialog", { name: "Добавить детекторы" });
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await next();
  await wizard.getByRole("button", { name: /^Фильтр списка/ }).click();
  await wizard.getByRole("button", { name: /^ещё нет/ }).click();
  await wizard.getByRole("checkbox", { name: `Выбрать подходящие (${String(bare.length)})` }).check();
  await next();
  await next();
  await wizard.getByRole("radio", { name: /^Ничего не делать/ }).check();
  await next();
  await page.getByRole("button", { name: new RegExp(`^Создать ${String(bare.length)} детектор`) }).click();
  await expect(page.getByText(new RegExp(`^Создан[оы]? ${String(bare.length)} детектор`))).toBeVisible({
    timeout: wait(15_000),
  });

  await expect
    .poll(async () => (await fights()).map((d) => d.parentId).toSorted(), {
      message: "по одному детектору драки на камерах папки, на других — как было",
    })
    .toEqual([...was, ...bare].toSorted());
  const now = was.filter((uid) => cameras.some((c) => c.uid === uid)).length + bare.length;
  await expect(main.getByText(new RegExp(`^Показано ${String(now)} из \\d+: `))).toContainText(folder.name);
});
