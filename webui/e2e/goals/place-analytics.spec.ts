import { expect, type Kind, test, wait } from "./goal.ts";

/** Имя объекта — внутри регулярного выражения. */
const escape = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Цель пользователя: «пусть детектор движения заработает на камере там, где аналитики ещё нет, и пусть в списке папки
// будет видно, что он там есть». Итог на сервере: на камере папки один включённый детектор движения; на экране, без
// перезагрузки: список детекторов папки больше не пустой.

test("место без аналитики: добавить детектор движения, и список детекторов папки не пустой", async ({
  page,
  api,
  go,
}) => {
  await api.need("createUnits", "deleteObjects");
  const cameras = await api.units("implements=vms.camera/1&limit=200");
  const bare = new Set((await api.units("implements=vms.camera/1&noDetector=true&limit=200")).map((u) => u.uid));
  const folders = await api.units("kind=folder&limit=200");
  // Папка без подпапок (детекторы подпапки — это и её детекторы), и ни на одной её камере детектора нет
  const places = folders.flatMap((folder) => {
    const own = cameras.filter((c) => c.folders?.includes(folder.uid));
    if (folders.some((f) => f.parentId === folder.uid) || !own.every((c) => bare.has(c.uid))) return [];
    // В мастере камеру ищут по имени: его нет в именах других камер
    const camera = own.find(
      (c) => c.status?.link !== "offline" && !cameras.some((x) => x !== c && x.name.includes(c.name)),
    );
    return camera ? [{ folder, camera }] : [];
  });
  api.absent(!places.length, "нет папки с камерами, где ни на одной нет детектора");
  const [place] = places;
  if (!place) return;
  const { folder, camera } = place;
  const detectors = () => api.units(`kind=det&parentId=${encodeURIComponent(camera.uid)}&limit=200`);
  await api.removeNew(
    "детекторы камеры",
    detectors,
    (u) => u.uid,
    () => true,
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );

  // Папка открыта, список сужен до неё, и он пуст
  await go(`#node=${encodeURIComponent(folder.uid)}&slice=det&group=folder`);
  const main = page.getByRole("main");
  await expect(
    main.getByText(new RegExp(`^Показано 0 из \\d+: открытая папка «${escape(folder.name)}»`)),
  ).toBeVisible();
  await expect(main.getByRole("cell", { name: `В папке «${folder.name}» нет детекторов`, exact: true })).toBeVisible();

  await main.getByRole("button", { name: "Добавить детекторы" }).first().click();
  const wizard = page.getByRole("dialog", { name: "Добавить детекторы" });
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^Движение Детектор сработает/ }).check();
  await next();
  // Мастер открыт из папки: её камеры уже отобраны
  await expect(wizard.getByText(new RegExp(`: открытая папка «${escape(folder.name)}»`))).toBeVisible();
  await wizard.getByRole("checkbox", { name: camera.name }).check();
  await next();
  await next();
  await wizard.getByRole("radio", { name: /^Ничего не делать/ }).check();
  await next();
  await page.getByRole("button", { name: /^Создать 1 детектор/ }).click();
  await expect(page.getByText("Создан 1 детектор")).toBeVisible({ timeout: wait(15_000) });

  await expect
    .poll(
      async () =>
        (await detectors()).map(({ properties }) => [properties["detectorKind"], properties["enabled"] !== false]),
      { message: "на камере один включённый детектор движения" },
    )
    .toEqual([["motion", true]]);
  await expect(
    main.getByText(new RegExp(`^Показано 1 из \\d+: открытая папка «${escape(folder.name)}»`)),
    "список детекторов папки не пустой",
  ).toBeVisible();
  await expect(main.getByRole("button", { name: camera.name, exact: true })).toBeVisible();
});

// Цель пользователя: «узнать, сколько детекторов в каждом из наших доменов». Итог: число на кнопке «Детекторы» — как на
// сервере; у домена, к которому вернулись, оно прежнее.

test("сколько детекторов в каждом домене", async ({ page, api, go }) => {
  const domains = await api.units("kind=domain&limit=200");
  api.absent(domains.length < 2, "доменов меньше двух");
  // Кроме детекторов камер, на кнопке — то, что ищет на сервере: внешний распознаватель, мультикамерный трекер
  const onServer = (k: Kind & { "x-ui-category"?: { group?: string }[] }) =>
    k["x-ui-category"]?.some((c) => c.group === "detsrv") === true;
  const kinds = (await api.kinds())
    .filter((k) => k.implements?.includes("vms.detector/1") || onServer(k))
    .map((k) => k.kind);
  api.absent(!kinds.length, "нет видов среза «Детекторы»");

  await go();
  const shown = page.getByRole("button", { name: /^Детекторы/ }).first();
  // Больше тысячи консоль заранее не читает: «1 000+»
  const number = async () => Number((await shown.innerText()).replace(/\D/g, ""));
  for (const { uid, name } of [...domains, ...domains.slice(0, 1)]) {
    const found = await api.units(`kind=${kinds.join(",")}&domainId=${encodeURIComponent(uid)}&limit=1000`);
    await page.locator("#domainBtn").click();
    await page
      .getByRole("menuitemradio")
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
      .click();
    await expect(page.locator("#domainBtn")).toContainText(name);
    await expect.poll(number, { message: `домен «${name}»` }).toBe(Math.min(found.length, 1000));
  }
});
