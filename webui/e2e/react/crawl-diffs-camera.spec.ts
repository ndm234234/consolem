import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Камера и детектор: расхождения со старой консолью, которые нашёл обходчик двух консолей
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const CAMERA = id(30000013);
const DETECTOR = id(30000016);
const EDGE = id(30000029);
const main = (page: Page) => page.locator("main");
const more = async (page: Page, item: string) => {
  await main(page).getByRole("button", { name: "Ещё", exact: true }).first().click();
  await page.getByRole("menuitem", { name: item }).click();
};

test("камера, «Детекторы»: «Удалить детектор?», «Будет удалён «…».»", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await main(page).getByRole("button", { name: "Удалить…" }).first().click();
  const ask = page.getByRole("dialog");
  await expect(ask).toHaveAccessibleName("Удалить детектор?");
  await expect(ask).toContainText(/Будет удалён «.+»\./);
});

test("детектор: план без группы, «Консоль сбросила изменения»", async ({ page, openApp }) => {
  await openApp(`#node=${DETECTOR}`);
  await main(page).getByRole("switch", { name: /Включ/ }).first().click();
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 1 изменение — Включено");
  await page.locator("#cardFoot").getByRole("button", { name: "Сбросить", exact: true }).click();
  await expect(page.getByText("Консоль сбросила изменения")).toBeVisible();
});

test("детектор: «Создать поддетектор…» открывает «Поддетекторы» с выбором типа", async ({ page, openApp }) => {
  await openApp(`#node=${DETECTOR}`);
  await more(page, "Создать поддетектор…");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(main(page).getByText("Выбрать тип. Консоль добавит поддетектор в черновик.")).toBeVisible();
});

test("детектор: правка поддетектора — одна строка «Поддетектор «…»» в плане", async ({ page, openApp }) => {
  await openApp(`#node=${DETECTOR}`);
  await main(page)
    .getByRole("tab", { name: /^Поддетекторы/ })
    .click();
  await main(page).getByRole("switch").last().click();
  await expect(page.locator("#cardFoot")).toContainText("— Поддетектор «Вход у двери»");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const row = page.getByRole("dialog").getByRole("row").filter({ hasText: "Поддетектор «Вход у двери»" });
  await expect(row).toContainText("вкл");
  await expect(row).toContainText("выкл");
});

test("камера, PTZ: «Пресет N: положение запомнено», отвязка — «число камер, которые консоль отвяжет»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  await main(page)
    .getByRole("button", { name: /Записать нынешнее положение/ })
    .first()
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Записать", exact: true }).click();
  await expect(page.getByText("Пресет 1: положение запомнено")).toBeVisible();
  await main(page)
    .getByRole("button", { name: /Отвязать обзорную камеру/ })
    .first()
    .click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("До «Применить» камеру вернёт «Сбросить» внизу");
  await expect(ask).toContainText("Чтобы подтвердить, ввести число камер, которые консоль отвяжет");
});

test("камера: «Сбросить к умолчаниям» — «12 к/с», «постоянный»; при правке блока — отказ", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await more(page, "Сбросить к умолчаниям…");
  const reset = page.getByRole("dialog");
  await expect(reset.getByRole("row").filter({ hasText: "«Второй»: к/с" })).toContainText("12 к/с");
  await expect(reset.getByRole("row").filter({ hasText: "«Второй»: Режим битрейта" })).toContainText("постоянный");
  await reset.getByRole("button", { name: "Отменить" }).click();
  await main(page).getByRole("button", { name: "Изменить", exact: true }).first().click();
  await more(page, "Сбросить к умолчаниям…");
  await expect(page.getByText("Закончить правку блоков карточки")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("камера, «Видео»: «Поток в просмотре» — имя из черновика", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  await main(page).getByRole("button", { name: "Изменить", exact: true }).first().click();
  await main(page)
    .getByRole("textbox", { name: /Имя потока/ })
    .first()
    .fill("Проверка 1");
  await main(page)
    .getByRole("region", { name: "Параметры потоков" })
    .getByRole("button", { name: "Добавить в план" })
    .click();
  await expect(main(page).getByRole("radiogroup", { name: "Поток в просмотре" })).toContainText("Проверка 1");
});

test("камера, «Обмен с камерой»: в правке пустое поле драйвера показывает умолчание «10»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const block = main(page).getByRole("region", { name: "Обмен с камерой" });
  await block.getByRole("button", { name: "Изменить", exact: true }).click();
  const timeout = block.getByRole("spinbutton", { name: /^Тайм-аут/ }).first();
  await expect(timeout).toHaveValue("10");
  // Стёртое поле не заполняется снова, пока его правят
  await timeout.fill("");
  await expect(timeout).toHaveValue("");
  await timeout.fill("12");
  await block.getByRole("button", { name: "Добавить в план" }).click();
  await expect(page.locator("#cardFoot")).toContainText("Обмен с камерой: Тайм-аут");
});

test("детектор, «Все параметры»: свойства этого детектора, имя и вид только для просмотра", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DETECTOR}`);
  await main(page).getByRole("button", { name: "Все параметры", exact: true }).first().click();
  await expect(main(page)).toContainText("Здесь свойства этого детектора по его схеме.");
  await expect(main(page)).toContainText(/Свойства детектора «Движение»: \d+ из \d+\./);
  await expect(main(page)).toContainText("Имя меняют в настройке");
  await expect(main(page)).toContainText("Вид детектора меняют в настройке");
  await expect(main(page).getByRole("textbox", { name: "Имя" }).first()).toBeDisabled();
  await main(page).getByRole("button", { name: "Вернуться к настройке" }).click();
  await more(page, "Все параметры");
  await expect(main(page)).toContainText(/Свойства детектора «Движение»/);
  await main(page).getByRole("button", { name: "Вернуться к настройке" }).click();
});

test("детектор: правка имени не меняет «Детектор работает с этими настройками»", async ({ page, openApp }) => {
  await openApp(`#node=${DETECTOR}`);
  await main(page).getByRole("textbox", { name: "Имя", exact: true }).last().fill("Проверка 1");
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 1 изменение — Имя");
  await expect(main(page).getByText("Детектор работает с этими настройками")).toBeVisible();
});

test("камера, надпись: цвет, который уже выбран, правки не даёт", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  const block = main(page).getByRole("region", { name: "Наложение текста" });
  await block.locator(".ot-name").first().click();
  await block.getByRole("radio", { name: "Белый" }).click();
  await expect(page.getByText(/^Не применено/)).toHaveCount(0);
  await block.getByRole("radio", { name: "Жёлтый" }).click();
  await expect(page.locator("#cardFoot")).toContainText("Надписи на кадре");
});

test("камера: с «Видео» на «PTZ» живое видео идёт дальше, второго запроса нет", async ({ page, openApp }) => {
  const live: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/units\/[^/]+\/live$/.test(new URL(r.url()).pathname)) live.push(r.url());
  });
  await openApp(`#node=${CAMERA}&tab=vid`);
  await expect.poll(() => live.length).toBe(1);
  await main(page).getByRole("button", { name: "PTZ", exact: true }).click();
  await expect(main(page).locator(".live-note").first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(live).toHaveLength(1);
});

test("камера, «Все параметры»: имя только для чтения, свойства сверх профиля отмечены", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await more(page, "Все параметры");
  await expect(main(page)).toContainText("Режим для опытных.");
  await expect(main(page)).toContainText("Имя меняют в настройке");
  await expect(main(page).getByRole("textbox", { name: "Имя" }).first()).toBeDisabled();
  await expect(main(page).getByText("сверх профиля").first()).toBeVisible();
});

test("камера: «Сбросить» закрывает открытый блок", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  const block = main(page).getByRole("region", { name: "Обмен с камерой" });
  await block.getByRole("button", { name: "Изменить", exact: true }).click();
  await block
    .getByRole("spinbutton", { name: /^Тайм-аут/ })
    .first()
    .fill("12");
  await block.getByRole("button", { name: "Добавить в план" }).click();
  await block.getByRole("button", { name: "Изменить", exact: true }).click();
  await expect(block.getByRole("button", { name: "Добавить в план" })).toBeVisible();
  await page.locator("#cardFoot").getByRole("button", { name: "Сбросить", exact: true }).click();
  await expect(block.getByRole("button", { name: "Добавить в план" })).toHaveCount(0);
  await expect(block.getByRole("button", { name: "Изменить", exact: true })).toBeVisible();
});

test("камера, «Просмотр»: «Предыдущие сутки» не меняют масштаб; строка состояния — без «Тестовый фрагмент»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  // Кусок записи стенда (assets/stub-piece.mp4) — H.264. WebKit в Playwright под Linux его не проигрывает: <video> даёт
  // ошибку, и строка, как в старой, — «Архив занят или не отвечает…». Иногда тест успевал прочитать строку до ошибки
  const h264 = await page.evaluate<string>(
    `document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"')`,
  );
  test.skip(h264 === "", "браузер не проигрывает H.264 куска записи стенда");
  const hour = main(page).getByRole("button", { name: "Час", exact: true });
  await expect(hour).toHaveAttribute("aria-pressed", "true");
  await main(page).getByRole("button", { name: "Предыдущие сутки" }).first().click();
  await expect(hour).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).locator(".live-note").first()).toContainText("Тестовый фрагмент");
  await expect(main(page).locator(".rl-sr").first()).toContainText(/^Запись/);
  await expect(main(page).locator(".rl-sr").first()).not.toContainText("Тестовый фрагмент");
});

test("детектор: план — «Тип», «Было» по умолчанию профиля; подпись «…в секундах»", async ({ page, openApp }) => {
  await openApp(`#node=${DETECTOR}`);
  await expect(main(page).getByRole("switch", { name: "Показывать время жизни трека в секундах" })).toBeVisible();
  await main(page).getByRole("switch", { name: "Записывать маску движения" }).click();
  await main(page).getByRole("combobox", { name: "Тип", exact: true }).selectOption({ label: "Номер" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("row").filter({ hasText: "Записывать маску движения" })).toContainText("вклвыкл");
  await expect(plan.getByRole("row").filter({ hasText: "Тип" })).toContainText("ДвижениеНомер");
});

test("окно детектора: открыт поддетектор — подсказка о точках; сброс — «Консоль сбросила изменения»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DETECTOR}`);
  await main(page)
    .getByRole("tab", { name: /^Поддетекторы/ })
    .click();
  const hint = main(page).locator(".dw-hint");
  await expect(hint).toHaveText("Чтобы изменить зону или линию, тянуть её или её точки мышью.");
  await main(page).locator(".dw-sub-t").filter({ hasText: "Вход у двери" }).click();
  await expect(hint).toContainText("Чтобы добавить точку, тянуть «+» на стороне зоны");
  await main(page).getByRole("button", { name: "Все поддетекторы" }).click();
  await main(page).getByRole("switch").last().click();
  await page.locator("#cardFoot").getByRole("button", { name: "Сбросить", exact: true }).click();
  await expect(page.getByText("Консоль сбросила изменения")).toBeVisible();
});

test("встроенное хранилище: подсказки «Постоянная репликация: …», «1 опорный кадр в 4 минуты», даты как в старой", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${EDGE}&tab=rep`);
  await main(page)
    .getByRole("radio", { name: /^Забирать всё/ })
    .click();
  await expect(page.getByText("Постоянная репликация: забирать всё")).toBeVisible();
  await main(page).getByLabel("Какие кадры забирать").selectOption({ label: "1 кадр в 240 с" });
  await expect(page.getByText("Прореживание кадров: 1 кадр в 240 с", { exact: true })).toBeVisible();
  await expect(main(page)).toContainText("Сервер забирает 1 опорный кадр в 4 минуты.");
  // Пропуск через полночь — с датой и в конце, как в старой: «09.12, 23:39–10.12, 00:07»
  await expect(main(page).locator(".er-gaps td").first()).toHaveText(
    /^\d\d\.\d\d, \d\d:\d\d–(\d\d\.\d\d, )?\d\d:\d\d$/,
  );
  await expect(main(page).locator(".er-st").first()).toHaveText(/^(работает|выключено)$/);
});

test("встроенное хранилище: правило по шаблону — что консоль подставила; другой шаблон — пункт добавлен", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${EDGE}&tab=rep`);
  await main(page)
    .getByRole("button", { name: /^По расписанию/ })
    .click();
  const wizard = page.getByRole("dialog");
  await expect(wizard).toContainText(/Консоль подставила камеры встроенного хранилища\. «.+» подставлено в действие 1/);
  await wizard.getByText(/^Копировать удержанные/).click();
  await expect(wizard).toContainText(/действие «Репликация · .+» добавлено как 2-е/);
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await expect(main(page)).toContainText(/Забрать записи из другого хранилища.+, Репликация · /);
});

test("«Добавить устройства»: в производителях камер нет источников событий, «Показаны первые 100 из …»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${EDGE}&tab=rep`);
  await page.getByRole("button", { name: "Добавить устройства" }).first().click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Производитель" }).first().click();
  await expect(page.getByText(/^Показаны первые 100 из \d+: уточните запрос$/)).toBeVisible();
  const list = page.getByRole("listbox");
  await expect(list.getByRole("option", { name: "Commax", exact: true })).toHaveCount(0);
});

test("мастер детектора: шаг, которого у вида нет, — «Не поддерживается»", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await main(page).getByRole("button", { name: "Детектор", exact: true }).first().click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("radio", { name: /^Контроль оператора/ }).check();
  await expect(wizard.getByRole("button", { name: /Правило\s*Не поддерживается/ })).toBeVisible();
});

for (const [uid, name] of [
  [id(30000334), "FaceCube+ — пост охраны"],
  [id(30000335), "Трекер здания"],
] as const)
  test(`ссылка на «${name}»: дерево — «Детекторы» по видам, строка выбрана`, async ({ page, openApp }) => {
    await openApp(`#node=${uid}&tab=gen`);
    const tree = page.getByRole("tree");
    await expect(tree.getByRole("treeitem", { name: /Все детекторы$/ })).toBeVisible();
    await expect(tree.getByRole("treeitem", { selected: true })).toContainText(name);
  });

test("камера, «Архив»: другое хранилище — состояние записи и порядок списка прежние", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const block = main(page).getByRole("region", { name: "Хранилища и запись" });
  await block.getByRole("button", { name: "Изменить", exact: true }).click();
  const storage = block.getByRole("combobox", { name: "Хранилище" }).first();
  const before = await storage.locator("option").allTextContents();
  await storage.selectOption({ label: "Сетевое хранилище — Склад ЗИП · сетевое" });
  await expect(storage.locator("option")).toHaveText(before);
  await expect(block).toContainText("запись: ждёт · На сервере нет места");
});

test("«Периферия», «Отметить в дереве» с одной строкой: вкладка камеры, у хранилища её нет — первая, «Репликация», как в старой", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=io`);
  await main(page).getByRole("button", { name: "Изменить", exact: true }).first().click();
  await main(page)
    .getByRole("checkbox", { name: /Встроенное хранилище/ })
    .first()
    .check();
  await main(page).getByRole("button", { name: "Отметить в дереве" }).click();
  await expect(main(page).locator(".tabs .tab")).toHaveText(["Репликация", "Хранилище"]);
  await expect(main(page).locator(".tabs .tab.on")).toHaveText("Репликация");
});
