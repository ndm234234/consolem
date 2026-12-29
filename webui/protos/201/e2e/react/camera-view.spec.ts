import { expect, startStand, test } from "../stand.ts";

test.use({ ui: "new" });
// «Главный вход»: есть динамик, реле и запись
const CAMERA = "30000013-0000-4000-8000-000000000000";

test("камера, «Просмотр»: живое, пауза, архив по шкале, снова живое", async ({ page, browserName, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  // На машинах GitHub WebKit не соединяется сам с собой (учебный шлюз — в той же странице)
  test.skip(!!process.env["CI"] && browserName === "webkit", "видео в Safari на GitHub");
  const frame = page.getByRole("group", { name: "Видео." });
  await expect(frame.getByText("Остановлено")).toBeVisible();
  await page.getByRole("button", { name: "Смотреть", exact: true }).click();
  await expect(frame.getByText("Идёт · через")).toBeVisible();

  // Перерисовка страницы видео не прерывает
  await page.getByRole("tab", { name: "Реле" }).click();
  await expect(frame.getByText("Идёт · через")).toBeVisible();
  await frame.press("k");
  await expect(frame.getByText("Живое · пауза")).toBeVisible();

  const bar = page.getByRole("slider", { name: "Шкала времени" });
  const box = await bar.boundingBox();
  if (!box) throw new Error("шкалы нет");
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(frame.getByText("Архив ·")).toBeVisible();
  await expect(frame.getByText("Тестовый фрагмент")).toBeVisible();
  await frame.getByLabel("Скорость").selectOption("4");
  await expect(frame.getByText(/Архив .* 4×/)).toBeVisible();

  await frame.press("End");
  await expect(frame.getByText("Идёт · через")).toBeVisible();
  await page.getByRole("button", { name: "Остановить" }).click();
  await expect(frame.getByText("Остановлено")).toBeVisible();
});

// Ссылку с временем открывает кнопка «Видео» в журнале: переход ждёт шкалу, иначе вместо записи — «Записи на этот момент
// нет». Учебная камера пишет первые 3 часа из каждых 4. Часы ставим на 10-ю минуту после пропуска, стенд — свой: назад
// его часы не переводят
test("камера, «Просмотр»: время из ссылки попало в пропуск — играет следующая запись", async ({ page }) => {
  const CELL = 4 * 3_600_000;
  const MIN = 60_000;
  const start = Math.ceil(Date.now() / CELL) * CELL;
  const now = start + 10 * MIN;
  const own = await startStand(["--page"]);
  try {
    const moved = await fetch(`${own.url}/test/clock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ advanceSec: Math.round((now - Date.now()) / 1000) }),
    });
    expect(moved.ok).toBe(true);
    await page.clock.install({ time: now });
    const asked: (string | null)[] = [];
    page.on("request", (r) => {
      const { pathname, searchParams } = new URL(r.url());
      if (pathname.endsWith("/playback")) asked.push(searchParams.get("at"));
    });
    const open = async (at: number) => {
      const place = `#node=${CAMERA}&tab=view&at=${new Date(at).toISOString()}`;
      await page.goto(`${own.url}/webui/dist/e2e/index.html${place}`);
      await expect(page.getByRole("group", { name: "Видео." }).getByText("Архив ·")).toBeVisible();
    };
    await open(start - 10 * MIN);
    await expect.poll(() => asked).toEqual([new Date(start).toISOString()]);

    // Шкала не прочиталась: где запись, решает сервер
    await page.route("**/timeline?*", (route) => route.fulfill({ status: 500, body: "" }));
    // Второй момент старше начального часа: его шкалу читают отдельно
    for (const at of [start + 5 * MIN, start - 90 * MIN]) {
      asked.length = 0;
      await page.goto("about:blank");
      await open(at);
      // Запись начинается за 3 с до момента
      await expect.poll(() => asked).toEqual([new Date(at - 3000).toISOString()]);
    }
  } finally {
    own.stop();
  }
});

test("камера, «Просмотр»: «Смотреть», пока шкала читается, — живое, переход по времени отменён", async ({
  page,
  browserName,
  openApp,
}) => {
  test.skip(!!process.env["CI"] && browserName === "webkit", "видео в Safari на GitHub");
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/playback")) asked.push(r.url());
  });
  let release: () => void = () => undefined;
  const held = new Promise<void>((ok) => {
    release = ok;
  });
  await page.route("**/timeline?*", async (route) => {
    await held;
    await route.continue();
  });
  await openApp(`#node=${CAMERA}&tab=view&at=${new Date(Date.now() - 10 * 60_000).toISOString()}`);
  const frame = page.getByRole("group", { name: "Видео." });
  await page.getByRole("button", { name: "Смотреть", exact: true }).click();
  await expect(frame.getByText("Идёт · через")).toBeVisible();
  const read = page.waitForResponse((r) => r.url().includes("/timeline?"));
  release();
  await read;
  // Шкала показала запись — переход, если бы он ждал, уже начался бы
  await expect(page.locator(".tl-s").first()).toBeVisible();
  await expect(frame.getByText("Идёт · через")).toBeVisible();
  expect(asked).toEqual([]);
});

// Контракт 0.95.0: система отдаёт шкалу, но запись не воспроизводит (ngp)
test("камера, «Просмотр»: без воспроизведения шкала двигается сама, на кадре — живое", async ({
  page,
  browserName,
  stand,
}) => {
  const read = await fetch(`${stand.url}/reference`);
  const { capabilities } = (await read.json()) as { capabilities: { operations: string[]; features: string[] } };
  const operations = capabilities.operations.filter((op) => op !== "getUnitPlayback");
  const reset = await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture: "demo",
      freezeClock: false,
      fixturePatch: { reference: { capabilities: { ...capabilities, operations } } },
    }),
  });
  expect(reset.ok).toBe(true);
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/playback")) asked.push(r.url());
  });
  // Не openApp: он сбросил бы объявление
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${CAMERA}&tab=view`);
  test.skip(!!process.env["CI"] && browserName === "webkit", "видео в Safari на GitHub");
  const frame = page.getByRole("group", { name: "Видео." });
  await page.getByRole("button", { name: "Смотреть", exact: true }).click();
  await expect(frame.getByText("Идёт · через")).toBeVisible();
  await expect(frame.getByRole("button", { name: "10" })).toHaveCount(0);

  await expect(page.getByText("Система не воспроизводит запись в консоли.")).toContainText("выгрузите отрезок");
  const bar = page.getByRole("slider", { name: "Шкала времени" });
  const at = async () => Number(await bar.getAttribute("aria-valuenow"));
  const start = await at();
  for (const key of ["PageUp", "PageUp"]) await bar.press(key);
  await expect.poll(async () => start - (await at())).toBeGreaterThan(100_000);
  await expect(frame.getByText("Идёт · через")).toBeVisible();

  // Вчера и обратно: шкала снова читает то, что у «сейчас»
  await page.getByRole("button", { name: "Предыдущие сутки" }).click();
  await expect.poll(async () => start - (await at())).toBeGreaterThan(3 * 3_600_000);
  await frame.getByRole("button", { name: "Живое" }).click();
  await expect.poll(async () => (await at()) - start).toBeGreaterThanOrEqual(0);
  await expect.poll(async () => Number(await bar.getAttribute("aria-valuemin"))).toBeGreaterThan(start - 86_400_000);
  await expect(frame.getByText("Идёт · через")).toBeVisible();
  expect(asked).toEqual([]);
});

// Запрос ngp 2026-12-15-165242Z, п. 3: молчит сервер камеры — отказ сразу и словами о сервере, без 21 повтора
test("камера, «Просмотр»: сервер камеры без связи — «сервер не отвечает»", async ({ page, openApp, stand }) => {
  const branch = "20000003-0000-4000-8000-000000000000"; // «Сервер — Филиал»: без связи
  const res = await fetch(`${stand.url}/units?kind=camera&limit=1000`);
  const { items } = (await res.json()) as {
    items: { uid: string; properties: { serverId?: string }; status: { link: string } }[];
  };
  const camera = items.find((u) => u.properties.serverId === branch && u.status.link === "online");
  await openApp(`#node=${camera?.uid ?? ""}&tab=view`);
  const asked: number[] = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.endsWith("/live")) asked.push(r.status());
  });
  const frame = page.getByRole("group", { name: "Видео." });
  await page.getByRole("button", { name: "Смотреть", exact: true }).click();
  await expect(frame.getByText(/сервер не отвечает/i)).toBeVisible();
  expect(asked).toEqual([409]);
});

test("камера, «Просмотр»: клавиша «?» открывает справку, Esc закрывает; календарь", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const frame = page.getByRole("group", { name: "Видео." });
  const help = page.getByRole("dialog", { name: "Горячие клавиши" });
  await frame.press("?");
  await expect(help).toBeVisible();
  await frame.press("Escape");
  await expect(help).toHaveCount(0);

  await page.getByTitle("Выбрать дату в календаре").click();
  const calendar = page.getByRole("dialog", { name: "Календарь записи" });
  await calendar.getByRole("button", { name: "Сегодня" }).click();
  await expect(calendar).toHaveCount(0);
  // День из календаря масштаб не меняет, как в старой
  await expect(page.getByRole("button", { name: "Час", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(frame.getByText("Архив ·")).toBeVisible();
});

test("камера, «Просмотр»: закладка, удержание, реле", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await page.getByRole("button", { name: "Закладка", exact: true }).click();
  const panel = page.getByRole("region", { name: "События и действия" });
  await panel.getByLabel("Комментарий").fill("Курьер у входа");
  await panel.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Курьер у входа" })).toBeVisible();

  await panel.getByRole("tab", { name: "Удержания" }).click();
  await panel.getByRole("button", { name: "Удержать показанное" }).click();
  await page.getByRole("dialog").getByLabel("Заметка").fill("Для полиции");
  await page.getByRole("dialog").getByRole("button", { name: "Удержать" }).click();
  await expect(panel.getByText("Для полиции")).toBeVisible();
  await panel.getByRole("button", { name: "Снять" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Снять" }).click();
  await expect(panel.getByText("отпущено").or(panel.getByText("Удержаний нет"))).toBeVisible();
  const holds = (await (await fetch(`${stand.url}/units/${CAMERA}/holds`)).json()) as {
    items: { releasedAt?: string }[];
  };
  expect(holds.items.every((h) => h.releasedAt)).toBe(true);

  await panel.getByRole("tab", { name: "Реле" }).click();
  await panel.getByRole("row", { name: "Реле замка" }).getByRole("button", { name: "Импульс 1 с" }).click();
  await expect(page.getByText("Реле замка: импульс отправлен")).toBeVisible();
});

test("камера, «Просмотр»: ручка меняет размер кадра и говорит его", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const frame = page.getByRole("group", { name: "Видео." });
  const handle = page.getByRole("separator", { name: "Размер видео" });
  const heightOf = async () => Math.round((await frame.boundingBox())?.height ?? 0);
  const box = await handle.boundingBox();
  if (!box) throw new Error("ручки нет");
  const first = await heightOf();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 100, { steps: 4 });
  await expect(page.locator(".vw-size-t")).toHaveText(new RegExp(`^\\d+ × ${first - 100}$`));
  await page.mouse.up();
  await expect(page.locator(".vw-size-t")).toHaveCount(0);
  expect(Math.abs((await heightOf()) - (first - 100))).toBeLessThan(2);
  await handle.press("ArrowDown");
  expect(Math.abs((await heightOf()) - (first - 60))).toBeLessThan(2);
  await handle.press("Home");
  expect(await heightOf()).toBe(first);
});

test("камера, «Просмотр»: панель и выключенный звук помнят", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const open = (name: string) => page.getByRole("button", { name, exact: true }).first().click();
  await page.getByRole("tab", { name: "Удержания" }).click();
  await page.getByRole("group", { name: "Видео." }).press("m");
  await open("Видео");
  await expect(page.getByRole("tab", { name: "Удержания" })).toHaveCount(0);
  await open("Просмотр");
  await expect(page.getByRole("tab", { name: "Удержания" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Включить звук (M)" })).toHaveCount(1);
});
