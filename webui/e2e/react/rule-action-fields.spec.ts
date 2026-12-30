import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Поля действий правила (прототип 199, пункты D11, D15, D16, F276, F277, F280, F283 отчёта о пробелах)
test.use({ ui: "new" });

const WALL = "Вход на видеостене по движению";
const ROLE = "80000004-0000-4000-8000-000000000000";
const SPEAKER = "30000028-0000-4000-8000-000000000000";
const MIC = "30000014-0000-4000-8000-000000000000";
/** Камера с обходом и одним архивом */
const DOOR = "30000013-0000-4000-8000-000000000000";
/** Поворотная камера без обходов */
const SPARE = "30000041-0000-4000-8000-000000000000";
/** Камера с несколькими архивами */
const ROOM = "30000043-0000-4000-8000-000000000000";
const NAS = "50000009-0000-4000-8000-000000000000";
const PLAN = "30000400-0000-4000-8000-000000000000";
const PARKING = "30000401-0000-4000-8000-000000000000";

type Step = Record<string, unknown>;
interface Rule {
  id: string;
  name: string;
  steps: Step[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rulesOf = async (url: string) => (await read<{ items: Rule[] }>(`${url}/rules`)).items;
const nameOf = async (url: string, uid: string) => (await read<{ name: string }>(`${url}/units/${uid}`)).name;
const on = (...uids: string[]) => ({
  include: uids.map((uid) => ({ uid })),
  exclude: [],
  gone: [],
  fromEvent: uids.length === 0,
});
const act = (action: string, target: object, params: object = {}) => ({ type: "unitAction", action, target, params });

/** Выключенное правило с этими шагами: записать через API и открыть */
async function openWith(page: Page, url: string, name: string, steps: object[], more: object = {}) {
  const base = (await rulesOf(url)).find((r) => r.name === WALL) ?? {};
  // Что сервер ставит сам, в новом правиле не пишут
  const own = /^(id|version|created|changed|mute|order|status)/;
  const body = Object.fromEntries(Object.entries(base).filter(([k]) => !own.test(k)));
  const res = await fetch(`${url}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, conditions: [], enabled: false, name, steps, ...more }),
  });
  expect(res.status, await res.text()).toBe(201);
  await page
    .getByRole("navigation", { name: "Разделы", exact: true })
    .getByText("Автоматизация", { exact: true })
    .click();
  await page.getByRole("treeitem", { name }).click();
  await expect(page.getByRole("main")).toContainText(name);
}
const stepOf = (page: Page, n = 1) => page.getByRole("group", { name: `Действие ${String(n)}`, exact: true });
const list = (step: Locator, name: string) => step.getByRole("combobox", { name, exact: true });
const options = async (box: Locator) => (await box.locator("option").allTextContents()).map((x) => x.trim());
const valuesOf = (box: Locator) =>
  box.locator("option").evaluateAll((all) => (all as unknown as { value: string }[]).map((o) => o.value));
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
/** Шаг правила на сервере */
async function saved(url: string, name: string, n = 0) {
  const step = (await rulesOf(url)).find((r) => r.name === name)?.steps[n];
  if (!step) throw new Error(`на сервере нет шага правила «${name}»`);
  return step;
}
/** Другая камера в цели шага */
async function retarget(page: Page, step: Locator, from: string, to: string) {
  await step.getByRole("button", { name: from, exact: true }).click();
  const box = page.getByRole("dialog");
  const mark = async (name: string) => {
    await box.getByRole("textbox", { name: "Поиск областей и устройств" }).fill(name);
    await box
      .getByRole("checkbox")
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
      .click();
  };
  await mark(from);
  await mark(to);
  await box.getByRole("button", { name: "Готово" }).click();
  await expect(box).toHaveCount(0);
}

test("D11: камеру выключают на минуты или без срока", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Ремонт", [act("disable", on(DOOR), { minutes: 15 })]);
  const step = stepOf(page);
  const minutes = step.getByRole("spinbutton", { name: "На сколько" });
  const forGood = step.getByRole("checkbox", { name: "без срока" });
  await expect(minutes).toHaveValue("15");
  await expect(forGood).not.toBeChecked();

  // Стёртое число — ошибка, а не «без срока»
  await minutes.fill("");
  await expect(step).toContainText("указать, на сколько минут выключить");
  await expect(forGood).not.toBeChecked();
  // Неверное число видно вместе с ошибкой
  await minutes.fill("-5");
  await expect(minutes).toHaveValue("-5");
  await expect(step.getByRole("alert").filter({ hasText: "Введите число не меньше 1." })).toBeVisible();
  await minutes.fill("15");

  await forGood.check();
  await expect(minutes).toBeDisabled();
  await expect(step).toContainText("Его включит другое правило или администратор");
  // Сняли галочку — вернулось прежнее число
  await forGood.uncheck();
  await expect(minutes).toHaveValue("15");
  await forGood.check();
  await expect(page.getByRole("main")).toContainText("без срока");
  await apply(page);
  expect((await saved(stand.url, "Ремонт"))["params"]).toEqual({});
});

test("D11: карточка камеры и дерево называют правило, а «на время» не обещают", async ({ page, openApp }) => {
  await openApp(`#node=${SPARE}`);
  const note = page.getByRole("main").getByText(/^Камеру выключило правило/);
  await expect(note).toContainText("Камеру выключило правило «Обслуживание — выключить камеры входа».");
  await expect(note).not.toContainText("на время");
  await expect(page.getByRole("img", { name: "Отключено по правилу", exact: true }).first()).toBeVisible();
});

test("F276: обход выбирают из обходов камеры, у другой камеры он свой", async ({ page, openApp, stand }) => {
  await openApp();
  const [door, spare] = await Promise.all([DOOR, SPARE].map((uid) => nameOf(stand.url, uid)));
  if (!door || !spare) throw new Error("в наборе demo нет камер");
  await openWith(page, stand.url, "Обход двора", [act("ptz.tour", on(DOOR), { command: "start" })]);
  const step = stepOf(page);
  await expect(step).toContainText("выбрать обход");
  await expect(list(step, "Обход").locator("option")).toHaveText(["Выберите…", "Обход входа"]);
  await list(step, "Обход").selectOption("Обход входа");
  await expect(step).not.toContainText("выбрать обход");
  await expect(page.getByRole("main")).toContainText("«Обход входа»");
  await step.getByRole("spinbutton", { name: /управлени/ }).fill("60");
  await apply(page);
  expect((await saved(stand.url, "Обход двора"))["params"]).toEqual({ command: "start", tour: "t1", holdSec: 60 });

  // Остановить можно любой обход, а держать управление незачем
  await list(step, "Команда").selectOption("stop");
  await expect(list(step, "Обход").locator("option").first()).toHaveText("любой, который идёт");
  await expect(step.getByRole("spinbutton")).toHaveCount(0);
  await list(step, "Обход").selectOption("");
  await apply(page);
  expect((await saved(stand.url, "Обход двора"))["params"]).toEqual({ command: "stop" });

  await list(step, "Обход").selectOption("Обход входа");
  await retarget(page, step, door, spare);
  await expect(step).toContainText("Вы выбрали другую камеру, поэтому консоль убрала обход «Обход входа».");
  await expect(step).toContainText("У камеры «Запасной вход» нет обходов, поэтому правило ничего не остановит.");
  await expect(list(step, "Обход")).toHaveValue("");
  await step.getByRole("button", { name: "Открыть вкладку PTZ" }).click();
  await expect(page.getByRole("tab", { name: /^Туры/ })).toBeVisible();
});

test("F276: камера из события — обход называют кодом", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Обход по событию", [act("ptz.tour", on(), { command: "start" })], {
    triggers: [
      { source: "unit", kinds: ["camera"], event: "motion", target: { ...on(), fromEvent: false }, match: {} },
    ],
  });
  const step = stepOf(page);
  await expect(step).toContainText("Камеры заранее не известны");
  await step.getByRole("textbox", { name: "Обход", exact: true }).fill("t1");
  await apply(page);
  expect((await saved(stand.url, "Обход по событию"))["params"]).toEqual({ command: "start", tour: "t1" });
});

test("F277: архив — только тот, куда камера пишет; другая камера снимает чужой", async ({ page, openApp, stand }) => {
  await openApp();
  const [door, room, nas] = await Promise.all([DOOR, ROOM, NAS].map((uid) => nameOf(stand.url, uid)));
  if (!door || !room || !nas) throw new Error("в наборе demo нет камер или архива");
  const camera = await read<{ properties: { archiveId: string; extraArchives: { archiveId: string }[] } }>(
    `${stand.url}/units/${ROOM}`,
  );
  const own = [camera.properties.archiveId, ...camera.properties.extraArchives.map((x) => x.archiveId)];
  const record = { duration: "min", minutes: 5 };
  await openWith(page, stand.url, "Запись в хранилище", [
    act("record", on(ROOM), record),
    act("record", on(DOOR), { ...record, archive: NAS }),
  ]);
  const step = stepOf(page);
  const archive = step.getByRole("combobox", { name: /^Архив/ });
  await expect(archive.locator("option")).toHaveCount(own.length + 1);
  expect((await valuesOf(archive)).slice(1)).toEqual(own);
  await archive.selectOption(NAS);
  // Правило с чужим архивом завели не здесь: выбранный виден, и о нём сказано
  await expect(stepOf(page, 2)).toContainText("Камера не пишет в этот архив");
  await expect(stepOf(page, 2).getByRole("combobox", { name: /^Архив/ })).toHaveValue(NAS);

  await retarget(page, step, room, door);
  await expect(step).toContainText(`Эта камера не пишет в архив «${nas}», поэтому консоль его убрала.`);
  await expect(archive).toHaveValue("");
  await apply(page);
  expect((await saved(stand.url, "Запись в хранилище"))["params"]).toEqual(record);
});

test("F277: слова о снятом архиве не переходят к шагу, который встал на это место", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const [door, room] = await Promise.all([DOOR, ROOM].map((uid) => nameOf(stand.url, uid)));
  if (!door || !room) throw new Error("в наборе demo нет камер");
  const record = { duration: "min", minutes: 5 };
  await openWith(page, stand.url, "Два шага записи", [
    act("record", on(ROOM), { ...record, archive: NAS }),
    act("record", on(SPARE), record),
  ]);
  await retarget(page, stepOf(page), room, door);
  await expect(stepOf(page)).toContainText("поэтому консоль его убрала");
  await stepOf(page)
    .getByRole("button", { name: /^Убрать|^Удалить/ })
    .click();
  await expect(stepOf(page, 2)).toHaveCount(0);
  await expect(stepOf(page)).toContainText("Запасной вход");
  await expect(stepOf(page)).not.toContainText("консоль его убрала");
});

test("D16: тревога — одна случайная камера и запись в архив тревог", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Тревога двора", [
    act("alarm", on(DOOR, SPARE), { priority: "normal" }),
    act("alarm", on(DOOR), { priority: "normal" }),
  ]);
  const step = stepOf(page);
  // Клик по галочке сразу после текста: строки под полем не сдвигают её из-под курсора
  await step.getByRole("textbox", { name: /^Текст тревоги/ }).fill("Человек во дворе");
  await step.getByRole("checkbox", { name: "Одна случайная камера из выбранных" }).click();
  await step.getByRole("checkbox", { name: "Записывать в архив тревог, пока идёт тревога" }).click();
  await expect(page.getByRole("main")).toContainText("одна случайная камера · запись в архив тревог");
  // Из одной камеры не выбирают
  await expect(stepOf(page, 2).getByRole("checkbox", { name: /^Одна случайная/ })).toHaveCount(0);
  await expect(stepOf(page, 2).getByRole("checkbox", { name: /^Записывать в архив тревог/ })).toBeVisible();
  await apply(page);
  expect((await saved(stand.url, "Тревога двора"))["params"]).toEqual({
    priority: "normal",
    text: "Человек во дворе",
    randomCamera: true,
    recordToArchive: true,
  });
  expect((await saved(stand.url, "Тревога двора", 1))["params"]).toEqual({ priority: "normal" });
  // Пробный запуск поднимает тревогу у одной камеры из двух
  await page.getByRole("button", { name: "Пробный запуск…" }).click();
  const trial = page.getByRole("dialog");
  await trial.getByRole("button", { name: "Запустить пробно" }).click();
  await expect(trial.getByRole("listitem").filter({ hasText: "одна случайная камера" })).toHaveCount(1);
});

test("D16: «Архив тревог» у камеры говорит и о тревоге, которую подняло правило", async ({ page, openApp }) => {
  await openApp(`#node=${DOOR}&tab=rec`);
  await expect(page.getByText("Видео тревоги, которую подняло правило, сервер пишет сюда")).toBeVisible();
});

test("D15: карта оператору — монитор и положение, у плана положения нет", async ({ page, openApp, stand }) => {
  await openApp();
  const view = { source: "client", action: "view", roleId: ROLE };
  await openWith(page, stand.url, "Карта парковки", [{ ...view, view: "map" }]);
  const step = stepOf(page);
  await expect(step.getByRole("spinbutton", { name: "Широта" })).toHaveCount(0);
  await list(step, "Карта").selectOption(PARKING);
  await step.getByRole("spinbutton", { name: "Широта" }).fill("55.75");
  await expect(step).toContainText("указать и широту, и долготу");
  await step.getByRole("spinbutton", { name: "Долгота" }).fill("37.62");
  await expect(step).not.toContainText("указать и широту, и долготу");
  await step.getByRole("spinbutton", { name: "Масштаб" }).fill("16");
  await step.getByRole("spinbutton", { name: /онитор/ }).fill("2");
  await apply(page);
  expect(await saved(stand.url, "Карта парковки")).toMatchObject({
    view: "map",
    mapId: PARKING,
    monitorNo: 2,
    lat: 55.75,
    lon: 37.62,
    zoom: 16,
  });

  // Шаг словами называет и команду, и карту
  await expect(page.getByRole("main")).toContainText("Экран · показать карту · «Парковка»");

  await list(step, "Карта").selectOption(PLAN);
  await expect(step).toContainText("Положение задают только у карты местности");
  await apply(page);
  const plan = await saved(stand.url, "Карта парковки");
  expect(plan).toMatchObject({ view: "map", mapId: PLAN, monitorNo: 2 });
  for (const id of ["lat", "lon", "zoom"]) expect(plan).not.toHaveProperty(id);
});

/** Правило, которое показывает оператору парковку */
const parking = { source: "client", action: "view", roleId: ROLE, view: "map", mapId: PARKING };
const placeDialog = (page: Page) => page.getByRole("dialog", { name: /^Положение на карте «Парковка»/ });

test("действие находят по тому, что оно делает: карта, микрофон, маршрут", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Поиск действия", []);
  const found = {
    карт: "Команда экрану оператора",
    микрофон: "Воспроизвести звук на устройстве",
    маршрут: "Обход поворотной камеры",
  };
  await page.getByRole("combobox", { name: "Добавить действие" }).last().click();
  for (const [word, name] of Object.entries(found)) {
    await page.getByPlaceholder("Поиск в списке…").fill(word);
    await expect(page.locator(".cbx").getByRole("option", { name, exact: true })).toBeVisible();
  }
});

test("D15: положение берут с самой карты — сдвинуть и приблизить", async ({ page, openApp, stand }) => {
  // Политика стенда запрещает чужие адреса. Место, где карта нужна, разрешает их
  const tiles = "https://tile.openstreetmap.org";
  await page.route("**/index.html*", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({
      response: answer,
      body: (await answer.text()).replace("img-src 'self'", `img-src 'self' ${tiles}`),
    });
  });
  await page.route(`${tiles}/**`, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
    }),
  );
  await openApp();
  await openWith(page, stand.url, "Карта парковки", [{ ...parking, lat: 55.75, lon: 37.62, zoom: 16 }]);
  const step = stepOf(page);
  await step.getByRole("button", { name: "Указать на карте…" }).click();
  const box = placeDialog(page);
  // Окно открывается с прежнего места
  await expect(box.getByRole("status")).toHaveText("55.75, 37.62 · масштаб 16");
  const map = await box.getByRole("application", { name: "Карта" }).boundingBox();
  if (!map) throw new Error("карты нет");
  const [x, y] = [map.x + map.width / 2, map.y + map.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 120, y - 80, { steps: 8 });
  // Рука остановилась и отпустила. Без остановки это бросок: WebKit шлёт движения подряд, скорость выходит огромной,
  // и карта едет дальше по инерции ещё несколько секунд
  await page.waitForTimeout(100);
  await page.mouse.up();
  // Карту потянули влево и вверх: центр восточнее и южнее
  await expect(box.getByRole("status")).toHaveText(/^55\.74\d*, 37\.62\d+ · масштаб 16$/);
  await box.getByRole("button", { name: "Приблизить" }).click();
  await expect(box.getByRole("status")).toHaveText(/масштаб 17$/);
  await box.getByRole("button", { name: "Готово" }).click();
  await expect(step.getByRole("spinbutton", { name: "Масштаб" })).toHaveValue("17");
  await apply(page);
  const now = await saved(stand.url, "Карта парковки");
  expect(now["zoom"]).toBe(17);
  expect(now["lat"]).toBeLessThan(55.75);
  expect(now["lon"]).toBeGreaterThan(37.62);
});

test("D15: карта недоступна — координаты вводят строкой", async ({ page, openApp, stand }) => {
  await page.route("**/assets/leaflet*.js", (route) => route.abort());
  await openApp();
  await openWith(page, stand.url, "Карта парковки", [parking]);
  const step = stepOf(page);
  await step.getByRole("button", { name: "Указать на карте…" }).click();
  const box = placeDialog(page);
  await expect(box.getByText("Карта недоступна. Введите координаты в полях.")).toBeVisible();
  await expect(box.getByRole("button", { name: "Готово" })).toBeDisabled();
  await box.getByRole("searchbox").fill("59.93, 30.31");
  await page.keyboard.press("Enter");
  await box.getByRole("button", { name: "Готово" }).click();
  await expect(step.getByRole("spinbutton", { name: "Широта" })).toHaveValue("59.93");
  await expect(step.getByRole("spinbutton", { name: "Долгота" })).toHaveValue("30.31");
  await step.getByRole("button", { name: "Очистить" }).click();
  await expect(step.getByRole("spinbutton", { name: "Широта" })).toHaveValue("");
});

test("D15: команды «остановить слайд-шоу» и «показать результаты поиска»", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Экран поста", [{ source: "client", action: "view", roleId: ROLE, view: "select" }]);
  const view = stepOf(page).getByRole("combobox").nth(1);
  for (const [label, value] of [
    ["остановить слайд-шоу", "stopSlideshow"],
    ["показать результаты поиска", "search"],
  ] as const) {
    await view.selectOption({ label });
    await apply(page);
    expect((await saved(stand.url, "Экран поста"))["view"]).toBe(value);
  }
});

test("F280: программу выбирают среди файлов сервера, задают параметры и чей экран", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openWith(page, stand.url, "Запуск программы", [
    { source: "client", action: "program", roleId: ROLE, path: "C:\\AxxonSoft\\POS\\siren.exe" },
  ]);
  const step = stepOf(page);
  await step.getByRole("textbox", { name: /^Параметры запуска/ }).fill("/on 5");
  const mine = step.getByRole("checkbox", { name: "Только у того, кто запустил правило" });
  await mine.check();
  await expect(step).toContainText("Программа запустится, если у этого человека есть роль из поля «Роль»");
  // Блок схемы называет программу
  await expect(page.getByRole("main")).toContainText("Программа · «C:\\AxxonSoft\\POS\\siren.exe»");
  // Правило запускает событие: запустившего нет
  await expect(step).toContainText("программа не запустится ни у кого");
  await step.getByRole("button", { name: "Обзор…" }).click();
  const files = page.getByRole("dialog");
  await files.getByText("pos_kassa.prl", { exact: true }).click();
  await files.getByRole("button", { name: "Выбрать файл" }).click();
  await expect(files).toHaveCount(0);
  await apply(page);
  expect(await saved(stand.url, "Запуск программы")).toMatchObject({
    path: "C:\\AxxonSoft\\POS\\pos_kassa.prl",
    args: "/on 5",
    executeOnInitiator: true,
  });
});

test("F280: правило держат для ручного запуска — предупреждать не о чем", async ({ page, openApp, stand }) => {
  await openApp();
  const program = { source: "client", action: "program", roleId: ROLE, path: "C:\\Tools\\siren.exe" };
  await openWith(page, stand.url, "Программа рукой", [{ ...program, executeOnInitiator: true }], { runMode: "manual" });
  await expect(stepOf(page).getByRole("checkbox", { name: "Только у того, кто запустил правило" })).toBeChecked();
  await expect(stepOf(page)).not.toContainText("программа не запустится ни у кого");
});

test("F283: звук с микрофона — микрофон с именем устройства и обязательный конец", async ({ page, openApp, stand }) => {
  await openApp();
  const door = await nameOf(stand.url, DOOR);
  await openWith(page, stand.url, "Объявление", [act("play", on(SPEAKER), { file: "/a.wav", until: "file" })]);
  const step = stepOf(page);
  await list(step, "Что воспроизвести").selectOption({ label: "звук с микрофона" });
  await expect(list(step, "Закончить").locator("option", { hasText: "файл" })).toHaveCount(0);
  await expect(list(step, "Закончить")).toHaveValue("time");
  const mics = list(step, "Микрофон");
  // Одинаковых имён в списке нет: рядом стоит устройство
  await expect(mics.locator("option", { hasText: `Микрофон · ${door}` })).toHaveCount(1);
  const names = await options(mics);
  expect(new Set(names).size).toBe(names.length);
  await mics.selectOption(MIC);
  await list(step, "Закончить").selectOption({ label: "когда правило остановит звук" });
  await expect(step.getByRole("spinbutton")).toHaveCount(0);
  await expect(step).toContainText("создать второе правило с действием «Остановить звук на устройстве»");
  // Текст правила и план — тоже с устройством
  await expect(page.getByRole("main")).toContainText(`микрофон «Микрофон · ${door}»`);
  await apply(page);
  expect((await saved(stand.url, "Объявление"))["params"]).toEqual({ source: "mic", micId: MIC, until: "stop" });
});

test("система не объявила полей — в форме их нет", async ({ page, openApp, stand }) => {
  interface Fields {
    properties?: Record<string, unknown>;
  }
  interface Kinds {
    items: { actions?: { id: string; params?: Fields }[] }[];
  }
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as Kinds;
    for (const kind of json.items)
      for (const { id, params } of kind.actions ?? []) {
        if (id === "alarm") for (const x of ["randomCamera", "recordToArchive"]) delete params?.properties?.[x];
        if (id === "play") for (const x of ["source", "micId"]) delete params?.properties?.[x];
        if (id === "disable") delete params?.properties?.["minutes"];
        if (id === "ptz.tour") delete params?.properties?.["tour"];
      }
    await route.fulfill({ response, json });
  });
  await page.route(/\/reference(\?|$)/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { ruleActions: { source: string; fields: { id: string }[] }[] };
    const later = ["mapId", "monitorNo", "lat", "lon", "zoom", "args", "executeOnInitiator"];
    for (const a of json.ruleActions)
      if (a.source === "client") a.fields = a.fields.filter((f) => !later.includes(f.id));
    await route.fulfill({ response, json });
  });
  await openApp();
  await openWith(page, stand.url, "Прежняя система", [
    act("alarm", on(DOOR, SPARE), { priority: "normal" }),
    act("play", on(SPEAKER), { file: "/a.wav" }),
    { source: "client", action: "view", roleId: ROLE, view: "map" },
    { source: "client", action: "program", roleId: ROLE, path: "C:\\siren.exe" },
    act("ptz.tour", on(DOOR), { command: "start" }),
  ]);
  await expect(stepOf(page).getByRole("textbox", { name: /^Текст тревоги/ })).toBeVisible();
  await expect(stepOf(page).getByRole("checkbox")).toHaveCount(0);
  await expect(stepOf(page, 2).getByRole("textbox", { name: "Звуковой файл" })).toBeVisible();
  await expect(list(stepOf(page, 2), "Что воспроизвести")).toHaveCount(0);
  await expect(list(stepOf(page, 3), "Карта")).toHaveCount(0);
  await expect(stepOf(page, 4).getByRole("textbox")).toHaveCount(1);
  await expect(stepOf(page, 4).getByRole("checkbox")).toHaveCount(0);
  // Поля обхода нет — и просить его нельзя
  await expect(list(stepOf(page, 5), "Обход")).toHaveCount(0);
  await expect(stepOf(page, 5)).not.toContainText("выбрать обход");
  // Новый шаг не несёт поля, которого система не знает: она такое правило отклонит
  await page.getByRole("combobox", { name: "Добавить действие" }).last().click();
  await page.getByPlaceholder("Поиск в списке…").fill("Выключить камеру");
  await page.locator(".cbx").getByRole("option", { name: "Выключить камеру, детектор или датчик" }).click();
  await apply(page);
  expect((await saved(stand.url, "Прежняя система", 5))["params"]).toEqual({});
});

test("F276: система требует обход и у «остановить» — форма просит его сразу", async ({ page, openApp, stand }) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { items: { actions?: { id: string; params?: object }[] }[] };
    for (const kind of json.items)
      for (const a of kind.actions ?? []) if (a.id === "ptz.tour") a.params = { ...a.params, required: ["tour"] };
    await route.fulfill({ response, json });
  });
  await openApp();
  await openWith(page, stand.url, "Остановить обход", [act("ptz.tour", on(DOOR), { command: "stop" })]);
  const step = stepOf(page);
  await expect(step).toContainText("«Обход»");
  await expect(list(step, "Обход").locator("option").first()).toHaveText("Выберите…");
  await list(step, "Обход").selectOption("Обход входа");
  await expect(step.getByRole("alert")).toHaveCount(0);
  await apply(page);
  expect((await saved(stand.url, "Остановить обход"))["params"]).toEqual({ command: "stop", tour: "t1" });
});
