import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Job {
  id: string;
  state: string;
  supervisedBy?: string;
  retryOf?: string;
  hasPassword?: boolean;
  request: { format: string; mode: string; cameras: unknown[]; titles?: { fields: string[] }; quality?: object };
}
// Записи стенда — по три часа из четырёх: берём время, за которое запись точно есть
const CELL = 4 * 3_600_000;
test.beforeEach(({ page }) => page.clock.install({ time: Math.floor(Date.now() / CELL) * CELL - CELL / 2 }));
const jobs = async (url: string) =>
  ((await (await fetch(`${url}/exports?mine=true`)).json()) as { items: Job[] }).items;

const order = async (page: Page, cameras: number) => {
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  for (let i = 0; i < cameras; i++) await page.locator(".exp-ti input").nth(i).check();
  await page.keyboard.press("Escape");
  await expect(page.getByText(/^около /)).toBeVisible();
};
/** Стенд, где запись камеры не выгружается: её сервер записи не отвечает */
const failing = async (page: Page, url: string, name: string | string[], more: object = {}) => {
  const { items } = (await (await fetch(`${url}/units?implements=vms.camera/1&limit=200`)).json()) as {
    items: { uid: string; name: string }[];
  };
  const cameras = [name].flat().map((x) => {
    const camera = items.find((c) => c.name === x);
    if (!camera) throw new Error(`нет камеры «${x}»`);
    return [camera.uid, "unreachable"];
  });
  const stand = { ...more, exportFail: Object.fromEntries(cameras) as Record<string, string> };
  const reset = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch: { stand } }),
  });
  expect(reset.ok, "стенд сбросился").toBe(true);
  await page.reload();
};
const pick = async (page: Page, names: string[]) => {
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  for (const name of names) {
    await page.getByRole("searchbox", { name: "Поиск камеры" }).fill(name);
    await page.getByRole("checkbox", { name, exact: true }).check();
  }
  await page.keyboard.press("Escape");
};
const go = (page: Page) => page.locator(".main-actions").getByRole("button", { name: "Экспорт" });

test("видео двух камер: заказ, ход, файл, ещё раз, удалить", async ({ page, openApp, stand }) => {
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await expect(go(page)).toBeDisabled();
  await order(page, 2);
  await expect(page.getByText("Склеить 2 камеры в один файл")).toBeVisible();
  await page.getByRole("tab", { name: "Качество видео" }).click();
  await page.getByLabel("Разрешение видео").selectOption("640x360");
  await expect(page.getByText(/с перекодированием/)).toBeVisible();
  await page.getByRole("tab", { name: "Титры" }).click();
  await page.getByLabel("Имя камеры", { exact: true }).check();
  await go(page).click();

  const row = page.locator("#tree .n", { hasText: "видео MKV" });
  await expect(row).toHaveAttribute("aria-current", "page");
  const file = page.getByRole("button", { name: "Скачать" });
  await expect(file).toBeVisible({ timeout: 20_000 });
  const [job] = await jobs(stand.url);
  expect(job?.request).toMatchObject({
    quality: { resolution: "640x360" },
    titles: { fields: ["dateTime", "cameraName"] },
  });
  const download = page.waitForEvent("download");
  await file.click();
  expect((await download).suggestedFilename()).toContain(".mkv");

  await page.getByRole("button", { name: "Ещё раз с этими настройками" }).click();
  await expect(page.locator(".exp-cam")).toHaveCount(2);
  await page.getByRole("tab", { name: /Качество видео/ }).click();
  await expect(page.getByLabel("Разрешение видео")).toHaveValue("640x360");

  await row.click();
  await page.getByRole("button", { name: "Удалить" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить" }).click();
  await expect(row).toContainText("удаляется");
  await expect(row).toBeHidden({ timeout: 20_000 });
  expect(await jobs(stand.url)).toHaveLength(0);
});

// Проход за человека 2026-12-16: после первой отметки список уезжал вниз, и второй щелчок попадал в соседнюю камеру
test("список камер стоит на месте, пока в нём выбирают", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  const boxes = page.locator(".exp-ti input");
  const second = await boxes.nth(1).boundingBox();
  if (!second) throw new Error("списка нет");
  await boxes.nth(0).check();
  await expect(page.locator(".exp-cam")).toHaveCount(1);
  await page.mouse.click(second.x + second.width / 2, second.y + second.height / 2);
  await expect(page.locator(".exp-cam")).toHaveCount(2);
  expect(await boxes.nth(1).boundingBox()).toEqual(second);
});

test("ошибки у полей: время, имя, конец раньше начала", async ({ page, openApp }) => {
  await openApp();
  await order(page, 1);
  const end = page.getByLabel("Конец");
  const value = await end.inputValue();
  await end.fill("завтра");
  await end.press("Enter");
  await expect(page.getByText("Время — в виде 26.10.2026 11:12:01")).toBeVisible();
  await expect(end).toHaveValue(value);
  await end.fill("01.12.2026 10:00:00");
  await end.press("Enter");
  await expect(page.getByText("Конец раньше начала")).toBeVisible();
  await expect(go(page)).toBeDisabled();
  await end.fill(value);
  await end.press("Enter");
  await expect(go(page)).toBeEnabled();
  await page.getByLabel("Имя файла").fill("");
  await expect(page.getByText("Имя файла не может быть пустым")).toBeVisible();
  await expect(go(page)).toBeDisabled();
});

test("негодное число: одна ошибка у поля, даже когда сервер поля не назвал", async ({ page, openApp }) => {
  let refused = 0;
  await page.route("**/exports/check", async (route) => {
    const body = route.request().postDataJSON() as { quality?: { maxFps?: number } };
    if (Number.isInteger(body.quality?.maxFps ?? 1)) return route.fallback();
    refused++;
    return route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      body: JSON.stringify({ code: "VALIDATION_FAILED", message: "" }),
    });
  });
  await openApp();
  await order(page, 1);
  await page.getByRole("tab", { name: "Специальные опции", exact: true }).click();
  const fps = page.getByLabel("Прореживание, кадр/с");
  await fps.fill("12.6");
  await fps.press("Enter");
  await expect(page.getByText("Ввести целое число")).toBeVisible();
  await expect.poll(() => refused).toBeGreaterThan(0);
  await expect(page.getByText("Есть ошибки: 1")).toBeVisible();
  await expect(page.locator(".exp-err")).toHaveCount(1);
  await expect(go(page)).toBeDisabled();
});

test("другой отказ сервера виден рядом с негодным числом", async ({ page, openApp }) => {
  await openApp();
  await order(page, 1);
  await page.route("**/exports/check", async (route) => {
    const body = route.request().postDataJSON() as object;
    const response = await route.fetch({ postData: { ...body, quality: undefined } });
    const errors = [{ field: "/format", code: "VALIDATION_FAILED", message: "" }];
    await route.fulfill({ response, json: { ...((await response.json()) as object), errors } });
  });
  await page.getByRole("tab", { name: "Специальные опции", exact: true }).click();
  const fps = page.getByLabel("Прореживание, кадр/с");
  await fps.fill("12.6");
  await fps.press("Enter");
  await expect(page.getByText("Есть ошибки: 2")).toBeVisible();
});

test("кадр: специальные опции недоступны, «Печать» — задание PDF", async ({ page, openApp, stand }) => {
  await openApp();
  await order(page, 1);
  await page.getByLabel("Формат").selectOption("jpg");
  await expect(page.getByRole("tab", { name: "Специальные опции" })).toBeDisabled();
  await expect(page.getByText("Время кадра")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Печать" }).click();
  expect((await download).suggestedFilename()).toContain(".pdf");
  expect((await jobs(stand.url))[0]?.request).toMatchObject({ format: "pdf", mode: "frame" });
});

test("готовый экспорт виден из другого раздела", async ({ page, openApp }) => {
  await openApp();
  await order(page, 1);
  await go(page).click();
  await page.getByRole("tab", { name: "Журнал" }).click();
  await expect(page.getByText(/Экспорт готов/)).toBeVisible({ timeout: 20_000 });
  await page.locator(".ttu").getByRole("button", { name: "Показать" }).click();
  await expect(page.getByRole("heading", { name: /видео MKV/ })).toBeVisible();
});

test("убрали камеру — её детекторов в заказе нет", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  await page.getByPlaceholder("Поиск камеры").fill("Главный вход");
  await page.getByRole("checkbox", { name: "Главный вход", exact: true }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Выделение" }).click();
  await page.getByRole("button", { name: "Выбрать детекторы" }).click();
  await page.locator(".exp-ti input").first().check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Выбрано: 1" })).toBeVisible();
  await page.getByRole("tab", { name: "Основное" }).click();
  await page
    .locator(".exp-cam", { hasText: "Главный вход" })
    .getByRole("button", { name: /^Убрать/ })
    .click();
  await page.getByRole("tab", { name: "Выделение" }).click();
  await expect(page.getByRole("button", { name: "Выбрать детекторы" })).toBeVisible();
});

test("сервер не говорит, был ли пароль: консоль спрашивает о нём и в повторе, и в «Ещё раз»", async ({
  page,
  openApp,
}) => {
  // Сервер до контракта 0.107.0: признака hasPassword нет
  const strip = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(strip)
      : x && typeof x === "object"
        ? Object.fromEntries(
            Object.entries(x)
              .filter(([key]) => key !== "hasPassword")
              .map(([key, value]) => [key, strip(value)]),
          )
        : x;
  await page.route(/\/exports(\?|\/|$)/, async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    return route.fulfill({ response, body: text && JSON.stringify(strip(JSON.parse(text))) });
  });
  await openApp();
  await order(page, 1);
  await go(page).click();
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Отменить", exact: true }).click();
  await main.getByRole("button", { name: "Повторить неудачные" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Сервер не сообщает, был ли у этой выгрузки пароль");
  await expect(ask.getByLabel("Пароль", { exact: true })).toBeFocused();
  await ask.getByRole("button", { name: "Отменить", exact: true }).click();
  await main.getByRole("button", { name: "Ещё раз с этими настройками" }).click();
  await expect(main).toContainText("Сервер не сообщает, был ли у прежней выгрузки пароль");
  await main.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(main).not.toContainText("Сервер не сообщает");
  // И у готового файла консоль не молчит
  await order(page, 1);
  await go(page).click();
  await expect(main.getByText(/^Сервер не сообщает, есть ли у файла пароль\./)).toBeVisible({ timeout: 20_000 });
});

// И-49: сервер пишет done, если файл дала хотя бы одна камера. Консоль говорила «Готово»
test("вышла часть камер: об этом говорят уведомление, список и карточка; файл с паролем виден", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await failing(page, stand.url, "Запасной вход");
  await pick(page, ["Главный вход", "Запасной вход"]);
  const main = page.getByRole("main");
  await main.getByLabel("Пароль", { exact: true }).fill("Секрет-файла");
  await go(page).click();
  await page.getByRole("tab", { name: "Журнал" }).click();
  await expect(page.getByText("Экспорт готов частично. Камер без файла: 1 из 2")).toBeVisible({ timeout: 20_000 });
  await page.locator(".ttu").getByRole("button", { name: "Показать" }).click();

  const row = page.locator("#tree .n", { hasText: "Главный вход +1" });
  await expect(row).toContainText("не удалось: 1 из 2");
  await expect(row.getByTitle("Готово частично")).toBeVisible();
  await expect(main.getByText("Готово частично", { exact: true })).toBeVisible();
  await expect(main.getByText("Камер без файла: 1 из 2")).toBeVisible();
  await expect(main.getByText("Готово", { exact: true })).toHaveCount(0);

  await expect(main.getByRole("row", { name: /\.zip/ })).toContainText("с паролем");
  // Файл на две камеры общий: консоль говорит, чьего видео в нём нет
  await expect(main.getByText("В файле нет видео с камеры: Запасной вход.", { exact: true })).toBeVisible();
  await expect(main.getByText(/^Файл откроется только с паролем, который ввели при заказе\./)).toBeVisible();
  // И в значениях полей: их текст страницы не содержит
  const inputs = await page.locator("input:not([type=checkbox]), textarea").all();
  const fields = await Promise.all(inputs.map((x) => x.inputValue()));
  expect(
    [await page.locator("body").innerText(), ...fields].join("\n"),
    "сам пароль консоль не показывает",
  ).not.toContain("Секрет-файла");
  expect(await jobs(stand.url)).toMatchObject([{ state: "done", hasPassword: true }]);

  // Повтор тоже не вышел: дальше повторяют его, а не прежнюю выгрузку
  const retry = main.getByRole("button", { name: "Повторить неудачные" });
  const ask = page.getByRole("dialog");
  const repeat = async () => {
    await retry.click();
    await ask.getByLabel("Пароль", { exact: true }).fill("Секрет-файла");
    await ask.getByRole("button", { name: "Повторить", exact: true }).click();
  };
  await repeat();
  await expect(main.getByText("Не удалось", { exact: true })).toBeVisible({ timeout: 20_000 });
  await row.click();
  const next = "Чтобы повторить ещё раз, нажать «Открыть повтор», затем «Повторить неудачные».";
  await expect(main.getByText(`У этой выгрузки уже есть повтор. Его состояние: «Не удалось». ${next}`)).toBeVisible();
  await expect(retry).toHaveCount(0);
  const open = main.getByRole("button", { name: "Открыть повтор" });
  await open.click();
  await expect(main.getByRole("heading", { name: /^Запасной вход/ })).toBeVisible();
  // Повторили и повтор: прежняя выгрузка ведёт к последнему, а не к тому, который ничего не дал
  await repeat();
  const repeats = page.locator("#tree .n", { hasText: "Запасной вход · видео" });
  await expect(repeats).toHaveCount(2);
  await row.click();
  await open.click();
  await expect(repeats.first()).toHaveAttribute("aria-current", "page");
});

test("удачный повтор: прежняя выгрузка ведёт к нему, а не предлагает повторить то же", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await order(page, 1);
  await go(page).click();
  const main = page.getByRole("main");
  const retry = main.getByRole("button", { name: "Повторить неудачные" });
  await main.getByRole("button", { name: "Отменить", exact: true }).click();
  await retry.click();
  await expect(main.getByRole("button", { name: "Скачать" })).toBeVisible({ timeout: 20_000 });
  await expect(main, "пароля не было").not.toContainText(/парол/i);
  const rowOf = (state: string) => page.locator("#tree .n", { has: page.getByTitle(state, { exact: true }) });
  await rowOf("Отменено").click();
  await expect(main.getByText("Отменено", { exact: true })).toBeVisible();
  await expect(
    main.getByText("У этой выгрузки уже есть повтор. Его состояние: «Готово».", { exact: true }),
  ).toBeVisible();
  await expect(retry).toHaveCount(0);
  await main.getByRole("button", { name: "Открыть повтор" }).click();
  await expect(rowOf("Готово")).toHaveAttribute("aria-current", "page");
  await expect(main.getByText("повтор неудачных")).toBeVisible();
  // Место, куда привела ссылка, моргает один раз: вернулись без ссылки — не моргает
  await expect(page.locator(".acc-flash")).toHaveCount(2);
  await expect(page.locator(".acc-flash")).toHaveCount(0);
  await page.getByRole("tab", { name: "Журнал" }).click();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await expect(main.getByText("повтор неудачных")).toBeVisible();
  await expect(page.locator(".acc-flash")).toHaveCount(0);

  // Повтор удалили вместе с файлом: повторить можно снова
  await rowOf("Отменено").click();
  const again = (await jobs(stand.url)).find((x) => x.retryOf);
  expect((await fetch(`${stand.url}/exports/${again?.id ?? ""}`, { method: "DELETE" })).ok).toBe(true);
  await expect(retry).toBeVisible();
});

// Права задаёт стенд, поэтому это не сценарий цели (e2e/goals)
test("второй человек и пароль по политике: в заказе и в повторе неудачных", async ({ page, openApp, stand }) => {
  await openApp();
  await failing(page, stand.url, "Главный вход", {
    exportGrant: { supervisorRequired: true, passwordRequired: true },
    exportSupervisor: { login: "boss", password: "верный" },
  });
  await pick(page, ["Главный вход"]);
  const main = page.getByRole("main");
  // Поле уходит на проверку, когда из него вышли
  const type = async (field: Locator, value: string) => {
    await field.fill(value);
    await field.blur();
  };
  // Полей «Пароль» два: у файла пароль обязателен по политике, у второго человека подпись без пометки
  const filePassword = main.getByLabel(/^Пароль обязательно$/);
  const bossPassword = main.getByLabel("Пароль", { exact: true });
  await expect(main.getByText("Подтверждение супервизора", { exact: true })).toBeVisible();
  await expect(main.getByText("Нужно подтверждение супервизора")).toBeVisible();
  await expect(go(page)).toBeDisabled();
  await type(filePassword, "Пароль-файла");
  await type(main.getByLabel("Логин супервизора"), "boss");
  await type(bossPassword, "неверный");
  await expect(main.getByText("Пользователь не найден, или пароль неправильный")).toBeVisible();
  await expect(go(page)).toBeDisabled();
  await type(bossPassword, "верный");
  await expect(go(page)).toBeEnabled();
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/exports"));
  await go(page).click();
  expect((await sent).postDataJSON()).toMatchObject({
    password: "Пароль-файла",
    supervisor: { login: "boss", password: "верный" },
  });

  // Прежние пароль и второй человек не действуют: консоль спрашивает снова
  const again = main.getByRole("button", { name: "Повторить неудачные" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  const [failed] = await jobs(stand.url);
  expect(failed).toMatchObject({ state: "failed", supervisedBy: "boss" });
  await again.click();
  const ask = page.getByRole("dialog");
  const confirm = ask.getByRole("button", { name: "Повторить", exact: true });
  await ask.getByLabel("Пароль", { exact: true }).fill("Новый-пароль");
  await ask.getByLabel("Логин супервизора").fill("boss");
  await ask.getByLabel("Пароль супервизора").fill("неверный");
  await confirm.click();
  await expect(page.getByText("Пользователь не найден, или пароль неправильный")).toBeVisible();
  expect(await jobs(stand.url), "с неверным паролем задания нет").toHaveLength(1);
  await ask.getByLabel("Пароль супервизора").fill("верный");
  const retried = page.waitForRequest((r) => r.url().endsWith("/retry-failed"));
  await confirm.click();
  expect((await retried).postDataJSON()).toEqual({
    password: "Новый-пароль",
    supervisor: { login: "boss", password: "верный" },
  });
  await expect(main.getByText("повтор неудачных")).toBeVisible();
  const all = await jobs(stand.url);
  expect(all).toHaveLength(2);
  expect(all.find((x) => x.retryOf === failed?.id)).toMatchObject({ supervisedBy: "boss" });
});

// И-91: о готовой выгрузке консоль говорила, а о той, где не вышла ни одна камера, молчала
test("не вышла ни одна камера: в другом разделе об этом говорит уведомление", async ({ page, openApp, stand }) => {
  await openApp();
  await failing(page, stand.url, "Запасной вход");
  await pick(page, ["Запасной вход"]);
  await go(page).click();
  await page.getByRole("tab", { name: "Журнал" }).click();
  // Уведомление называет камеру и причину
  const said = page.locator(".ttu").filter({ hasText: "Запасной вход»: сервер записи не отвечает" });
  await expect(said).toBeVisible({ timeout: 20_000 });
  expect(await jobs(stand.url)).toMatchObject([{ state: "failed" }]);
  await said.getByRole("button", { name: "Показать" }).click();
  await expect(page.getByRole("main").getByText("Не удалось", { exact: true })).toBeVisible();
});

test("не вышли все камеры, и их несколько: уведомление говорит, что файлов нет", async ({ page, openApp, stand }) => {
  await openApp();
  await failing(page, stand.url, ["Главный вход", "Запасной вход"]);
  await pick(page, ["Главный вход", "Запасной вход"]);
  await go(page).click();
  await page.getByRole("tab", { name: "Журнал" }).click();
  await expect(page.getByText("Экспорт не удался. Файлов нет ни с одной из 2 камер")).toBeVisible({ timeout: 20_000 });
});

test("выгрузку отменили сами: уведомления о неудаче нет", async ({ page, openApp, stand }) => {
  await openApp();
  await order(page, 1);
  await go(page).click();
  await page.getByRole("main").getByRole("button", { name: "Отменить", exact: true }).click();
  await page.getByRole("tab", { name: "Журнал" }).click();
  await expect.poll(async () => (await jobs(stand.url))[0]?.state).toBe("cancelled");
  await page.waitForTimeout(500);
  await expect(page.getByText(/Не удалось выгрузить|Экспорт не удался/)).toHaveCount(0);
});
