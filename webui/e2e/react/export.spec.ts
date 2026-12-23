import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Job {
  id: string;
  state: string;
  supervisedBy?: string;
  retryOf?: string;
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
});

// Права задаёт стенд, поэтому это не сценарий цели (e2e/goals)
test("второй человек и пароль по политике: в заказе и в повторе неудачных", async ({ page, openApp, stand }) => {
  await openApp();
  const { items } = (await (await fetch(`${stand.url}/units?implements=vms.camera/1&limit=200`)).json()) as {
    items: { uid: string; name: string }[];
  };
  const camera = items.find((c) => c.name === "Главный вход");
  if (!camera) throw new Error("нет камеры");
  const reset = await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture: "demo",
      freezeClock: false,
      fixturePatch: {
        stand: {
          exportGrant: { supervisorRequired: true, passwordRequired: true },
          exportSupervisor: { login: "boss", password: "верный" },
          exportFail: { [camera.uid]: "unreachable" },
        },
      },
    }),
  });
  expect(reset.ok, "стенд сбросился").toBe(true);
  await page.reload();
  await page.getByRole("tab", { name: "Экспорт" }).click();
  await page.getByRole("button", { name: "Добавить камеры" }).click();
  await page.getByRole("searchbox", { name: "Поиск камеры" }).fill(camera.name);
  await page.getByRole("checkbox", { name: camera.name, exact: true }).check();
  await page.keyboard.press("Escape");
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
