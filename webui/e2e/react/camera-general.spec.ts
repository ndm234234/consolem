import { clickApply, expect, test } from "../stand.ts";

// Камера, вкладка «Подключение»: звук, папки и место на карте (COVERAGE.md, «Карточка камеры»)
test.use({ ui: "new" });
const CAMERA = "30000013-0000-4000-8000-000000000000";
const MIC = "30000014-0000-4000-8000-000000000000";
const SPEAKER = "30000028-0000-4000-8000-000000000000";

const propertiesOf = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units/${uid}`)).json()) as { properties: Record<string, unknown> }).properties;

test("микрофон, его вход и динамик: правка уходит в сами устройства, а не в камеру", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const box = page.getByRole("region", { name: "Идентификация объекта" });
  const mic = box.getByRole("switch", { name: "Микрофон", exact: true });
  const speaker = box.getByRole("switch", { name: "Динамик", exact: true });
  await expect(mic).toHaveAttribute("aria-checked", "false");
  await expect(speaker).toHaveAttribute("aria-checked", "true");
  const camera = await propertiesOf(stand.url, CAMERA);
  await mic.click();
  await box.getByLabel("Тип входа").selectOption({ label: "Микрофонный вход" });
  await speaker.click();
  await page.getByRole("button", { name: "Показать план (3)" }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect.poll(() => propertiesOf(stand.url, MIC)).toMatchObject({ enabled: true, inputType: "mic" });
  expect(await propertiesOf(stand.url, SPEAKER)).toMatchObject({ enabled: false });
  expect(await propertiesOf(stand.url, CAMERA)).toEqual(camera);
  await page.reload();
  await expect(mic).toHaveAttribute("aria-checked", "true");
  await expect(speaker).toHaveAttribute("aria-checked", "false");
});

test("папки объекта: поиск по имени и по пути", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const search = page.getByPlaceholder("Имя или путь папки…");
  const rows = page.getByRole("main").getByRole("link").filter({ hasText: "объект добавлен в эту папку" });
  await expect(rows.first()).toBeVisible();
  await search.fill("ночной");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Ночной обход");
  // «Главное здание» — середина пути «Офис на Тверской / Главное здание / Входная группа»
  await search.fill("главное здание");
  await expect(rows.first()).toContainText("Главное здание");
  await expect(rows.filter({ hasNotText: "Главное здание" })).toHaveCount(0);
  await search.fill("нет такой папки");
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Ничего не найдено")).toBeVisible();
});

const HOSTS = "https://tile.openstreetmap.org https://nominatim.openstreetmap.org";
test("место на карте: найти адрес, поставить точку, повернуть стрелку азимута", async ({ page, openApp, stand }) => {
  // Политика стенда запрещает чужие адреса. Место, где карта нужна, разрешает их
  await page.route("**/index.html*", async (route) => {
    const answer = await route.fetch();
    const body = (await answer.text()).replace(
      "img-src 'self'",
      `connect-src 'self' ${HOSTS}; img-src 'self' ${HOSTS}`,
    );
    await route.fulfill({ response: answer, body });
  });
  const tile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>';
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: tile }),
  );
  const asked: (string | null)[] = [];
  await page.route("https://nominatim.openstreetmap.org/**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("q"));
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: [{ lat: "59.93", lon: "30.31", display_name: "Невский проспект, Санкт-Петербург" }],
    });
  });
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Указать на карте" }).click();
  const dialog = page.getByRole("dialog", { name: "Указать на карте — «Главный вход»" });
  await expect(dialog.getByText("55.751244, 37.618423 · 180°")).toBeVisible();
  await dialog.getByRole("searchbox").fill("Невский");
  await dialog.getByRole("button", { name: "Найти" }).click();
  await dialog.getByRole("button", { name: "Невский проспект, Санкт-Петербург" }).click();
  expect(asked).toEqual(["Невский"]);
  await expect(dialog.getByText("59.930000, 30.310000 · 180°")).toBeVisible();

  // Стрелка смотрит вниз (180°); её конец — вправо от точки: 90°
  const map = await dialog.getByRole("application", { name: "Карта" }).boundingBox();
  if (!map) throw new Error("карты нет");
  const [x, y] = [map.x + map.width / 2, map.y + map.height / 2];
  await page.mouse.move(x, y + 64);
  await page.mouse.down();
  await page.mouse.move(x + 90, y, { steps: 5 });
  await page.mouse.up();
  await expect(dialog.getByText("59.930000, 30.310000 · 90°")).toBeVisible();
  // Щелчок левее и ниже: точка южнее и западнее, азимут прежний
  await page.mouse.click(x - 100, y + 60);
  await expect(dialog.getByText(/^59\.92\d{4}, 30\.30\d{4} · 90°$/)).toBeVisible();
  await dialog.getByRole("button", { name: "Готово" }).click();

  await page.getByRole("button", { name: "Показать план (3)" }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect.poll(async () => (await propertiesOf(stand.url, CAMERA))["azimuth"]).toBe(90);
  const { lat, lon } = await propertiesOf(stand.url, CAMERA);
  expect(lat).toBeCloseTo(59.93, 2);
  expect(lon).toBeCloseTo(30.31, 1);
  expect(lat).toBeLessThan(59.93);
  expect(lon).toBeLessThan(30.31);

  // Повернули только стрелку: точка та же. Страницу перечитать: сразу после «Применить» карточка рисуется заново
  // и закрывает открытое окно (docs/ideas.md, И-78)
  await page.reload();
  await page.getByRole("button", { name: "Указать на карте" }).click();
  await expect(dialog.getByText(/ · 90°$/)).toBeVisible();
  // Ручка на конце стрелки: карта рисует её, когда загрузилась
  await dialog.locator(".geo-handle").hover();
  await page.mouse.down();
  await page.mouse.move(x, y + 90, { steps: 5 });
  await page.mouse.up();
  await expect(dialog.getByText(/ · 180°$/)).toBeVisible();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect
    .poll(async () => {
      const now = await propertiesOf(stand.url, CAMERA);
      return [now["azimuth"], now["lat"], now["lon"]];
    })
    .toEqual([180, lat, lon]);
});

test("место на карте: карта недоступна — координаты строкой", async ({ page, openApp }) => {
  await page.route("**/assets/leaflet*.js", (route) => route.abort());
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Указать на карте" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Карта недоступна. Введите координаты в полях.")).toBeVisible();
  await dialog.getByRole("searchbox").fill("95, 30");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText("Координаты вне допустимых пределов.")).toBeVisible();
  await dialog.getByRole("searchbox").fill("59.93, 30.31");
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByLabel("Широта")).toHaveValue("59.93");
  await expect(page.getByLabel("Долгота")).toHaveValue("30.31");
});
