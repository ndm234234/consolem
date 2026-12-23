import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";
test.use({ ui: "new" });
const CAMERA = "30000121-0000-4000-8000-000000000000";

/** Применить план; операция идёт, пока не позовут ответ: стенд кончает её сразу, а человек успевает печатать. */
async function applyHeld(page: Page): Promise<() => void> {
  let free = () => {};
  const wait = new Promise<void>((go) => (free = go));
  await page.route(
    (url) => url.pathname === "/operations",
    async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const answer = await route.fetch();
      return route.fulfill({ response: answer, json: { ...((await answer.json()) as object), state: "running" } });
    },
  );
  await page.route("**/operations/*", async (route) => {
    await wait;
    await route.continue();
  });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.locator(".modal")).toHaveCount(0);
  return () => free();
}

// Строка плана «к/с, битрейт» — одна; крестик убирает обе правки
test("крестик сводной строки потока убирает все её правки", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await page.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Включить" }).click();
  const sub = page.getByRole("region", { name: "Параметры потоков" }).getByRole("group", { name: "Второй" });
  await sub.getByLabel("Кадров в секунду").fill("10");
  await sub.getByRole("spinbutton", { name: /^Наибольший битрейт/ }).fill("600");
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  const rows = plan.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await plan.getByRole("button", { name: /Убрать из плана: .*битрейт/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(plan).not.toContainText("битрейт");
});

// Фигуру тянут, пока фокус в поле другого блока, — правка у своего блока
test("маску тянут с фокусом в другом блоке: «Отменить» у маски, не у потоков", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const mask = page.getByRole("region", { name: "Маска приватности" });
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  const text = page.getByRole("region", { name: "Наложение текста" });
  await mask.getByRole("button", { name: "Прямоугольник" }).click();
  const frame = mask.getByRole("application");
  for (const at of [80, 200]) await frame.click({ position: { x: at, y: at } });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(mask.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
  await streams.getByLabel("Имя потока").first().focus();
  // Блок маски после «Применить» рисуется заново
  await expect(() => frame.scrollIntoViewIfNeeded({ timeout: 1000 })).toPass();
  const box = await frame.boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + 140, box.y + 140);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 160, { steps: 5 });
  await page.mouse.up();
  await expect(mask.getByRole("button", { name: "Отменить", exact: true })).toBeVisible();
  await expect(streams.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
  await expect(text.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
});

// Пока план применяют, человек печатает в другом блоке
test("«Применить» не перерисовывает блок, в котором печатают", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("region", { name: "Подключение" }).getByLabel("IP-адрес", { exact: true }).fill("192.168.2.99");
  const free = await applyHeld(page);
  const field = page.getByRole("region", { name: "Идентификация объекта" }).getByRole("textbox").first();
  await field.focus();
  const node = await field.elementHandle();
  free();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  // Поле то же самое, а не нарисованное заново
  expect(await node.isVisible()).toBe(true);
  await expect(field).toBeFocused();
});

// Блок после «Применить» рисуется заново; окно, которое из него открыли, ждёт человека
test("окно, открытое из блока, пока план применяют, не закрывается само", async ({ page, openApp }) => {
  // Карта здесь не нужна, а её сервера у стенда нет
  await page.route("**/assets/leaflet*.js", (route) => route.abort());
  await openApp(`#node=${CAMERA}&tab=gen`);
  const geo = page.getByRole("region", { name: "Геолокация" });
  const lat = geo.getByLabel("Широта");
  await lat.fill("55.75");
  await geo.getByLabel("Долгота").fill("37.61");
  await geo.getByLabel(/^Азимут/).fill("45");
  const free = await applyHeld(page);
  const open = geo.getByRole("button", { name: "Указать на карте" });
  const field = await lat.elementHandle();
  // Клавишей: в Safari щелчок мышью фокус на кнопку не ставит
  await open.press("Enter");
  const map = page.getByRole("dialog", { name: /^Указать на карте/ });
  await expect(map.getByText("55.750000, 37.610000 · 45°")).toBeVisible();
  const node = await map.elementHandle();
  free();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  await applied(page);
  // Окно то же самое, а не открытое снова
  expect(await node.isVisible()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(map).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect(lat).toHaveValue("55.750000");
  // Окно закрыли — блок нарисован заново: набранное в его полях относилось к прежней правке
  await expect.poll(() => field.isVisible()).toBe(false);
});

/** План применён: его строки внизу карточки нет. Под окном карточка скрыта от программ чтения с экрана. */
const applied = (page: Page) =>
  expect(page.getByRole("button", { name: /^Показать план/, includeHidden: true })).toHaveCount(0);

test("окно сменилось следующим («Загрузка…» → форма), а план применился раньше: форма открыта", async ({
  page,
  openApp,
}) => {
  let answer = () => {};
  const wait = new Promise<void>((go) => (answer = go));
  await page.route("**/units/*/creatable*", async (route) => {
    await wait;
    await route.continue();
  });
  await openApp(`#node=${CAMERA}&tab=vid`);
  await page.getByRole("switch", { name: "Отправлять настройки устройству" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Включить" }).click();
  const streams = page.getByRole("region", { name: "Параметры потоков" });
  await streams.getByRole("group", { name: "Второй" }).getByLabel("Кадров в секунду").fill("10");
  const free = await applyHeld(page);
  await streams.getByRole("button", { name: "Поток", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Загрузка…")).toBeVisible();
  free();
  await applied(page);
  answer();
  await expect(dialog.getByRole("button", { name: "Создать" })).toBeVisible();
  // Окно на месте и дальше: блок ждёт, пока его закроют
  await page.waitForTimeout(300);
  await expect(dialog.getByRole("button", { name: "Создать" })).toBeVisible();
});

test("меню строки открыто, пока план применяют: оно и вопрос из него не исчезают, фокус возвращается", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища" });
  await storages.getByRole("combobox").nth(1).selectOption({ index: 1 });
  const free = await applyHeld(page);
  const more = storages.getByRole("button", { name: /^Ещё · / }).first();
  await more.press("Enter");
  const drop = page.getByRole("menuitem", { name: "Отвязать от хранилища…" });
  await expect(drop).toBeVisible();
  const node = await drop.elementHandle();
  free();
  await applied(page);
  expect(await node.isVisible()).toBe(true);
  await drop.press("Enter");
  const ask = page.getByRole("dialog", { name: "Отвязать от хранилища" });
  await expect(ask).toBeVisible();
  // Вопрос встал вместо меню: блок ждёт и его
  await page.waitForTimeout(300);
  await expect(ask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await expect(more).toBeFocused();
});

test("файл на сервере выбирают, пока применяют план: выбранное остаётся в поле", async ({ page, openApp }) => {
  await openApp("#node=20000001-0000-4000-8000-000000000000&tab=web");
  const card = page.getByRole("region", { name: "Сертификат HTTPS" });
  await card.getByRole("radio", { name: "На сервере" }).check();
  await card.getByLabel("Путь к сертификату").fill("D:\\Certs\\fullchain.pem");
  await card.getByLabel("Путь к сертификату").press("Tab");
  await expect(card.getByText("Указать файл ключа")).toBeVisible();
  await card.getByLabel("Путь к ключу").fill("D:\\Certs\\privkey.pem");
  await card.getByLabel("Путь к ключу").press("Tab");
  await expect(card.getByText("В плане")).toBeVisible();
  await page.getByLabel(/^Порт HTTP(?!S)/).fill("8080");
  // Сертификат ушёл до операции, а блоки рисуются заново после неё
  const free = await applyHeld(page);
  await card.getByRole("button", { name: "Обзор…" }).first().click();
  const files = page.getByRole("dialog", { name: /^Выбрать файл на сервере/ });
  await expect(files).toBeVisible();
  free();
  await applied(page);
  await files.getByRole("option", { name: /^D:/ }).dblclick();
  await files.getByRole("option", { name: /^Certs/ }).dblclick();
  await files.getByRole("option", { name: /^fullchain\.pem/ }).click();
  await files.getByRole("button", { name: "Выбрать файл" }).click();
  await expect(files).toHaveCount(0);
  await expect(card.getByLabel("Путь к сертификату")).toHaveValue(/fullchain\.pem$/);
  await page.waitForTimeout(300);
  await expect(card.getByLabel("Путь к сертификату")).toHaveValue(/fullchain\.pem$/);
});

// Набранное с ошибкой в план не идёт, но его можно отменить
test("регистратор: негодный адрес — у блока «Отменить», плана нет", async ({ page, openApp }) => {
  await openApp("#node=30000046-0000-4000-8000-000000000000&tab=gen");
  const conn = page.getByRole("region", { name: "Подключение" });
  const address = conn.getByLabel("IP-адрес");
  const was = await address.inputValue();
  await address.fill("0.0.0.0");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  await conn.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(address).toHaveValue(was);
  await expect(conn.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
});

test("поле изменили ещё раз, пока план применяют: новое значение остаётся в плане", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const ip = page.getByRole("region", { name: "Подключение" }).getByLabel(/^IP-адрес/);
  await ip.fill("192.168.2.99");
  const free = await applyHeld(page);
  await ip.fill("192.168.2.100");
  free();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  await expect(ip).toHaveValue("192.168.2.100");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog").locator("tbody tr")).toContainText(["192.168.2.99"]);
  await expect(page.getByRole("dialog").locator("tbody tr")).toContainText(["192.168.2.100"]);
});

test("полю вернули прежнее значение, пока план применяют: возврат остаётся в плане", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const ip = page.getByRole("region", { name: "Подключение" }).getByLabel(/^IP-адрес/);
  const was = await ip.inputValue();
  await ip.fill("192.168.2.99");
  const free = await applyHeld(page);
  await ip.fill(was);
  free();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  await expect(ip).toHaveValue(was);
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const row = page.getByRole("dialog").locator("tbody tr");
  await expect(row).toContainText(["192.168.2.99"]);
  await expect(row).toContainText([was]);
});

/** Камера за NAT: сервер принимает правку сразу, а применяет через минуту своих часов (SERVER_OFFLINE с kept). */
async function openNat(page: Page, url: string) {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { units } = JSON.parse(readFileSync(file, "utf8")) as {
    units: { uid: string; status?: { observed?: object } }[];
  };
  const fixturePatch = {
    units: units.map((u) =>
      u.uid === CAMERA ? { ...u, status: { ...u.status, observed: { ...u.status?.observed, direct: false } } } : u,
    ),
  };
  await post(`${url}/test/reset`, { fixture: "demo", freezeClock: false, fixturePatch });
  await page.goto(`${url}/webui/dist/e2e/index.html#node=${CAMERA}&tab=gen`);
}
async function post(url: string, body: object) {
  const headers = { "Content-Type": "application/json" };
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  expect(res.ok).toBe(true);
}
const LATER = "Сервер принял изменение и применит его позже";

test("сервер применит правку позже, а имя вернули: возврат ждёт в плане", async ({ page, stand }) => {
  await openNat(page, stand.url);
  const name = page.getByRole("region", { name: "Идентификация объекта" }).getByRole("textbox", { name: /^Имя/ });
  const was = await name.inputValue();
  await name.fill("Новое имя");
  const free = await applyHeld(page);
  await name.fill(was);
  free();
  await expect(page.getByText(/^Сервер принял 1 изменение/)).toBeVisible();
  await expect(page.getByText(LATER)).toBeVisible();
  await expect(page.getByText(/Принято, применится/)).toHaveCount(0);
  await expect(name).toHaveValue(was);
  const show = page.getByRole("button", { name: /^Показать план/ });
  const row = page.getByRole("dialog").locator("tbody tr");
  // Вторую правку до применения первой сервер не берёт: она ждёт дальше, карточка говорит почему
  await show.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  // Закрыть отчёт, а не окно плана: на загруженном компьютере оно ещё открыто
  await page
    .getByRole("dialog", { name: /^Отчёт/ })
    .getByRole("button", { name: "Закрыть", exact: true })
    .last()
    .click();
  await expect(page.getByText("предыдущее изменение ещё не применено")).toBeVisible();
  // До применения и после него строка одна и та же
  for (const applied of [false, true]) {
    if (applied) {
      await post(`${stand.url}/test/clock`, { advanceSec: 61 });
      await expect(page.getByRole("checkbox", { name: "Отметить «Новое имя»" }).first()).toBeVisible();
      await expect(page.getByText(/объект изменился|ещё не применено\. Подождать/)).toHaveCount(0);
    }
    await show.click();
    await expect(row).toHaveCount(1);
    await expect(row.locator("td").nth(2)).toHaveText("Новое имя");
    await expect(row.locator("td").nth(3)).toHaveText(was);
    await page.getByRole("dialog").getByRole("button", { name: "Назад" }).click();
  }
});

test("сервер применит правку позже: применять её не зовут, в план идёт только новое, а она применяется сама", async ({
  page,
  stand,
}) => {
  await openNat(page, stand.url);
  const name = page.getByRole("region", { name: "Идентификация объекта" }).getByRole("textbox", { name: /^Имя/ });
  await name.fill("Новое имя");
  (await applyHeld(page))();
  const show = page.getByRole("button", { name: /^Показать план/ });
  await expect(page.getByText(LATER)).toBeVisible();
  await expect(show).toHaveCount(0);
  await expect(page.getByText(/^Не применено/)).toHaveCount(0);
  await expect(page.getByText("В плане", { exact: true })).toHaveCount(0);
  // Дерево говорит то же, что карточка; новая правка — снова «не применено»
  const row = page.locator("#tree").getByRole("treeitem", { selected: true });
  const ip = page.getByRole("region", { name: "Подключение" }).getByLabel(/^IP-адрес/);
  const was = await ip.inputValue();
  const chip = row.locator(".busy-chip, .draft-chip");
  await expect(row.getByText("выполняется операция")).toHaveCount(0);
  await expect(chip).toHaveText("принято");
  await expect(chip).toHaveAttribute("title", `${LATER}.`);
  await ip.fill("192.168.2.77");
  await expect(chip).toHaveText("не применено");
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 1 изменение — IP");
  await show.click();
  await expect(page.getByRole("dialog").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("dialog").locator("tbody tr")).toContainText("192.168.2.77");
  await page.getByRole("dialog").getByRole("button", { name: "Назад" }).click();
  await page.locator("#cardFoot").getByRole("button", { name: "Сбросить" }).click();
  await expect(ip).toHaveValue(was);
  await expect(name).toHaveValue("Новое имя");
  await expect(show).toHaveCount(0);
  await expect(chip).toHaveText("принято");
  // Новая правка того же поля поверх принятой: сбросили её — поле показывает принятое
  await name.fill("Третье имя");
  await page.locator("#cardFoot").getByRole("button", { name: "Сбросить" }).click();
  await expect(name).toHaveValue("Новое имя");
  // Перезагрузка страницы ожидания не прерывает
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("consolem.webui.draft")))
    .toMatch(/"accepted":\{"/);
  await page.reload();
  await expect(page.getByText(LATER)).toBeVisible();
  await expect(name).toHaveValue("Новое имя");
  // Найденное поиском тоже узнаёт новое имя
  const found = page.locator("#tree").getByRole("checkbox", { name: "Отметить «Ворота №1»" });
  await page.getByRole("combobox", { name: "Поиск" }).fill("Ворота №1");
  await expect(page.getByText(/^Найдено:/)).toBeVisible();
  await expect(found.first()).toBeVisible();
  await post(`${stand.url}/test/clock`, { advanceSec: 61 });
  await expect(show).toHaveCount(0);
  await expect(page.getByText(LATER)).toHaveCount(0);
  await expect(name).toHaveValue("Новое имя");
  await expect(found).toHaveCount(0);
  await expect(page.locator("#tree").locator(".busy-chip, .draft-chip")).toHaveCount(0);
});

// Операция прошла, а камеру консоль ещё перечитывает: план по прежней базе назвал бы своё же значение чужим,
// а конец первой отправки закрыл бы новое окно
test("план сразу после «Применить»: ждёт камеру и остаётся открытым", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const ip = page.getByRole("region", { name: "Подключение" }).getByLabel(/^IP-адрес/);
  const was = await ip.inputValue();
  await ip.fill("192.168.2.99");
  let free = () => {};
  const wait = new Promise<void>((go) => (free = go));
  let sent = false;
  await page.route(
    (url) => url.pathname === "/operations" || url.pathname === `/units/${CAMERA}`,
    async (route) => {
      if (route.request().method() === "POST") sent = true;
      else if (sent) await wait;
      await route.continue();
    },
  );
  const show = page.getByRole("button", { name: /^Показать план/ });
  const dialog = page.getByRole("dialog");
  await show.click();
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  await ip.fill(was);
  await expect(show).toBeDisabled();
  free();
  await show.click();
  await expect(dialog.locator("tbody tr")).toContainText(["192.168.2.99"]);
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(ip).toHaveValue(was);
  await expect(show).toHaveCount(0);
});

test("имя допечатывают, пока применяют план другой камеры: фокус остаётся в поле", async ({ page, openApp }) => {
  const other = "30000122-0000-4000-8000-000000000000";
  await openApp(`#node=${CAMERA}&tab=gen`);
  const name = page.getByRole("region", { name: "Идентификация объекта" }).getByLabel(/^Имя/);
  await name.fill("Ворота");
  await page.evaluate(`location.hash = "#node=${other}&tab=gen"`);
  await expect(name).not.toHaveValue("Ворота");
  await page
    .getByRole("region", { name: "Подключение" })
    .getByLabel(/^IP-адрес/)
    .fill("192.168.2.98");
  const free = await applyHeld(page);
  await page.evaluate(`location.hash = "#node=${CAMERA}&tab=gen"`);
  await expect(name).toHaveValue("Ворота");
  // Курсор — в конец. End на macOS его не двигает, стрелка вправо снимает выделение у конца на всех системах
  await name.press("ControlOrMeta+a");
  await name.press("ArrowRight");
  await page.keyboard.type(" се");
  free();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  await page.keyboard.type("вер");
  await expect(name).toHaveValue("Ворота север");
});

test("число вне пределов: начало набора в план не уходит", async ({ page, openApp }) => {
  await openApp("#node=30000327-0000-4000-8000-000000000000");
  const volume = page.locator("main").getByRole("spinbutton", { name: /^Громкость/ });
  await volume.press("ControlOrMeta+a");
  await page.keyboard.type("15");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toBeVisible();
  await page.keyboard.type("0");
  await expect(volume).toHaveValue("150");
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("поля, которые сервер менять не даёт (Unit.writable), закрыты", async ({ page, openApp }) => {
  await page.route(
    (url) => url.pathname.endsWith(`/units/${CAMERA}`),
    async (route) => {
      const answer = await route.fetch();
      await route.fulfill({
        response: answer,
        json: { ...((await answer.json()) as object), writable: ["ip", "short"] },
      });
    },
  );
  await openApp(`#node=${CAMERA}&tab=gen`);
  const conn = page.getByRole("region", { name: "Подключение" });
  await expect(conn.getByLabel(/^IP-адрес/)).toBeEnabled();
  await expect(conn.locator("input:enabled")).toHaveCount(1);
  const ident = page.getByRole("region", { name: "Идентификация объекта" });
  // Микрофон и динамик — другие объекты, их сервер не закрыл
  await expect(ident.getByLabel(/^Имя/)).toBeDisabled();
  await expect(ident.getByRole("switch", { name: /^Включён/ })).toHaveAttribute("aria-disabled", "true");
});

test("имя потока: стёртое и чужое новое имя набор не портят", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const name = page.getByRole("region", { name: "Параметры потоков" }).getByLabel("Имя потока").nth(1);
  await name.fill("Мой поток");
  await page.evaluate(async () => {
    const path = "/units/30000121-0002-4000-8000-000000000000";
    const { version } = (await (await fetch(path)).json()) as { version: string };
    await fetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
      body: JSON.stringify({ name: "Чужое" }),
    });
  });
  await expect(page.getByRole("group", { name: "Чужое" })).toBeVisible();
  await expect(name).toHaveValue("Мой поток");
  await expect(name).toBeFocused();
});

test("сертификат: негодные файлы можно отменить, в план они не идут", async ({ page, openApp }) => {
  await openApp("#node=20000001-0000-4000-8000-000000000000&tab=web");
  const card = page.getByRole("region", { name: "Сертификат HTTPS" });
  const file = (name: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from("не сертификат") });
  await card.getByLabel("Файл сертификата").last().setInputFiles(file("плохой.pem"));
  await expect(card).toContainText("плохой.pem");
  await card.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(card).not.toContainText("плохой.pem");
  await expect(card.getByRole("button", { name: "Отменить", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("«Имя пользователя» набрали и стёрли — правки нет", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const login = page.getByRole("region", { name: "Подключение" }).getByLabel(/^(Имя пользователя|Логин|Пользователь)/);
  await login.fill("а");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toBeVisible();
  await login.fill("");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});
