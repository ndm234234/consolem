import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Сообщения и вложения в правиле (прототип 192, пункты DX1, D10, D13, D17, F293, F283 отчёта о пробелах)
test.use({ ui: "new" });

const CAMERA = "30000013-0000-4000-8000-000000000000";
const SERVER = "20000001-0000-4000-8000-000000000000";
const WALL = "Вход на видеостене по движению";

interface Unit {
  uid: string;
  name: string;
  version: string;
  properties: Record<string, unknown>;
  status?: { link?: string };
}
type Step = Record<string, unknown>;
interface Rule {
  id: string;
  name: string;
  steps: Step[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const unitsOf = async (url: string, kind: string) =>
  (await read<{ items: Unit[] }>(`${url}/units?kind=${kind}&limit=50`)).items;
/** Архив, куда пишет камера: другого список не предлагает */
const archiveOf = async (url: string, uid: string) => {
  const camera = await read<Unit>(`${url}/units/${uid}`);
  return read<Unit>(`${url}/units/${String(camera.properties["archiveId"])}`);
};
const rulesOf = async (url: string) => (await read<{ items: Rule[] }>(`${url}/rules`)).items;
const stepsOf = async (url: string, name: string) => (await rulesOf(url)).find((r) => r.name === name)?.steps ?? [];
const pick = (list: readonly Unit[], n = 0) => {
  const unit = list[n];
  if (!unit) throw new Error("в наборе demo нет нужного объекта");
  return unit;
};

/** Правило с этим событием и действием: записать через API и открыть */
async function openWith(page: Page, url: string, name: string, more: object) {
  const base = (await rulesOf(url)).find((r) => r.name === WALL) ?? {};
  // Что сервер ставит сам, в новом правиле не пишут
  const own = /^(id|version|created|changed|mute|order|status)/;
  const body = Object.fromEntries(Object.entries(base).filter(([k]) => !own.test(k)));
  const res = await fetch(`${url}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, conditions: [], name, ...more }),
  });
  expect(res.status, await res.text()).toBe(201);
  await page
    .getByRole("navigation", { name: "Разделы", exact: true })
    .getByText("Автоматизация", { exact: true })
    .click();
  await page.getByRole("treeitem", { name }).click();
  await expect(page.getByRole("main")).toContainText(name);
}
const main = (page: Page) => page.getByRole("main");
const stepOf = (page: Page, n = 1) => page.getByRole("group", { name: `Действие ${n}`, exact: true });
const kindOf = (page: Page, n = 1) => stepOf(page, n).getByLabel(`Вид пункта ${n}`);
const field = (step: Locator, name: string) => step.getByRole("combobox", { name, exact: true });
/** Пункты списка переменных у текста с этой подписью */
const varsOf = (step: Locator, label: string | RegExp) =>
  step
    .locator(".rl-tplf")
    .filter({ has: step.page().getByRole("textbox", { name: label }) })
    .getByRole("combobox", { name: "Вставить переменную" });
const names = async (list: Locator) =>
  (await list.locator("optgroup option").allTextContents()).map((x) => x.replace(/[{}]/g, ""));
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
const mail = { source: "ntf", action: "email", to: "ohrana@object.local", subject: "Тревога" };
const on = (uid: string) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
const event = (code: string, kind: string, uid: string) => [
  { source: "unit", kinds: [kind], event: code, target: on(uid), match: {} },
];
const PLATE = event("plate.recognized", "camera", CAMERA);
async function remove(url: string, { uid, version }: Unit) {
  const res = await fetch(`${url}/objects/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), items: [{ id: uid, version }] }),
  });
  expect(res.ok, await res.text()).toBe(true);
}
/** Пункт открытого списка с поиском */
const found = (page: Page, name: RegExp) => page.locator(".cbx").getByRole("option", { name });

test("DX1: список переменных — только те, у которых при событии правила есть значение", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openWith(page, stand.url, "Номер у ворот", { triggers: PLATE, steps: [mail] });
  const plate = await names(varsOf(stepOf(page), /^Тема/));
  expect(plate).toEqual(expect.arrayContaining(["камера", "plate", "plateDirection", "cameraName", "dateTime"]));
  for (const no of ["gender", "cpuUsage", "startTime", "successRecordCheck", "comment"])
    expect(plate).not.toContain(no);

  await openWith(page, stand.url, "Нагрузка", { triggers: event("load.high", "server", SERVER), steps: [mail] });
  const load = await names(varsOf(stepOf(page), /^Тема/));
  expect(load).toEqual(expect.arrayContaining(["правило", "cpuUsage", "archiveUsage", "eventNode"]));
  for (const no of ["plate", "cameraName", "rectangles"]) expect(load).not.toContain(no);

  // Правило без события: ни события, ни источника
  await openWith(page, stand.url, "Отчёт", { start: "manual", triggers: [], steps: [mail] });
  expect(await names(varsOf(stepOf(page), /^Тема/))).toEqual([
    "камера",
    "устройство",
    "событие",
    "время",
    "правило",
    "dateTime",
    "serverDateTime",
  ]);
});

test("DX1: переменную находят поиском и вставляют на место курсора; лишняя названа под полем", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openWith(page, stand.url, "Номер у ворот", { triggers: PLATE, steps: [mail] });
  const subject = stepOf(page).getByRole("textbox", { name: /^Тема/ });
  await subject.fill("Въезд: ");
  await varsOf(stepOf(page), /^Тема/).click();
  await page.keyboard.type("номер автомобиля");
  await found(page, /\{plate\}/).click();
  await expect(subject).toHaveValue("Въезд: {plate}");
  await expect(subject).toBeFocused();
  await subject.fill("Въезд: {plate}, {gender}");
  await expect(stepOf(page)).toContainText(
    "Ни события правила, ни это действие не дают значения для {gender}. Убрать эту переменную",
  );
});

test("D17: письмо — оповещатель, вложение и редкие поля доходят до сервера", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Письмо с видео", { steps: [mail] });
  const step = stepOf(page);
  const [via, agent, archive] = [
    pick(await unitsOf(stand.url, "email")),
    pick(await unitsOf(stand.url, "export")),
    await archiveOf(stand.url, CAMERA),
  ];
  // Без вложения о камере и видео не спрашивают
  await expect(field(step, "Камера вложения")).toHaveCount(0);
  await field(step, "Оповещатель").selectOption(via.uid);
  await expect(step).toContainText(`Письмо уходит через «${via.name}»`);
  await field(step, "Вложение").selectOption("video");
  await expect(field(step, "Камера вложения")).toContainText("Камера события");
  await step.getByRole("spinbutton", { name: /^Длина видео, с/ }).fill("20");
  await step.getByText("Ещё параметры").click();
  await field(step, "Агент экспорта").selectOption(agent.uid);
  await field(step, "Архив вложения").selectOption(archive.uid);
  await step.getByRole("spinbutton", { name: /^Начать раньше, с/ }).fill("5");
  await step.getByRole("switch", { name: "Всё в одном письме" }).click();
  await apply(page);
  const saved = {
    ...mail,
    notifier: via.uid,
    attach: "video",
    videoSec: 20,
    exportAgent: agent.uid,
    attachArchive: archive.uid,
    videoOffsetSec: 5,
    oneLetter: true,
  };
  expect(await stepsOf(stand.url, "Письмо с видео")).toEqual([saved]);
  // Вложение сняли — поля о нём уходят из шага
  await field(step, "Вложение").selectOption("none");
  await expect(field(step, "Камера вложения")).toHaveCount(0);
  await apply(page);
  const [bare] = await stepsOf(stand.url, "Письмо с видео");
  expect(Object.keys(bare ?? {})).not.toEqual(expect.arrayContaining(["videoSec"]));
  expect(bare).toMatchObject({ notifier: via.uid });
});

test("D13: SMS — номер, текст с переменной, свой оповещатель; выключенный назван до сохранения", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openWith(page, stand.url, "SMS охране", { steps: [mail] });
  await kindOf(page).selectOption("Отправить SMS");
  const step = stepOf(page);
  const on = (await unitsOf(stand.url, "sms")).filter((u) => u.properties["enabled"] !== false);
  await step.getByRole("textbox", { name: /^Номер телефона/ }).fill("+74950000000");
  await step.getByRole("textbox", { name: /^Текст SMS/ }).fill("{камера}: движение");
  const off = (await unitsOf(stand.url, "sms")).find((u) => u.properties["enabled"] === false);
  if (off) {
    await field(step, "Оповещатель").selectOption(off.uid);
    await expect(step).toContainText(`SMS не уйдёт: «${off.name}» выключен.`);
  }
  await field(step, "Оповещатель").selectOption(pick(on).uid);
  await expect(step).not.toContainText("SMS не уйдёт");
  await apply(page);
  expect(await stepsOf(stand.url, "SMS охране")).toEqual([
    { source: "ntf", action: "sms", to: "+74950000000", text: "{камера}: движение", notifier: pick(on).uid },
  ]);
});

test("уйдёт ли сообщение: облако — у выбранного оповещателя письма, шлюз SMS — уже с правкой из карточки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const byName = async (kind: string, name: string) =>
    pick((await unitsOf(stand.url, kind)).filter((u) => u.name === name));
  const boss = await byName("email", "Email — руководство");
  const shift = await byName("email", "Email — дежурная смена");
  const guard = await byName("sms", "SMS — охрана");
  const domain = pick((await unitsOf(stand.url, "domain")).filter((u) => u.name === "Домен 1"));
  const off = await fetch(`${stand.url}/units/${domain.uid}/actions/cloud.unbind`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ params: {} }),
  });
  expect(off.ok, await off.text()).toBe(true);
  const sms = { source: "ntf", action: "sms", to: "+74950000000", text: "Тревога", notifier: guard.uid };
  await openWith(page, stand.url, "Письмо и SMS", { steps: [{ ...mail, notifier: boss.uid }, sms] });
  await expect(stepOf(page)).toContainText(`Письмо не уйдёт: оповещатель «${boss.name}» работает через AxxonNet`);
  await field(stepOf(page), "Оповещатель").selectOption(shift.uid);
  await expect(stepOf(page)).toContainText(`Письмо уходит через «${shift.name}». SMTP-сервер:`);
  await expect(stepOf(page)).not.toContainText("не уйдёт");
  await field(stepOf(page), "Оповещатель").selectOption(boss.uid);
  await expect(stepOf(page, 2)).toContainText(`SMS уходит через «${guard.name}»`);
  await stepOf(page, 2).getByRole("button", { name: "Открыть оповещатель" }).click();
  await main(page).getByRole("textbox", { name: "Шлюз / API" }).fill("");
  await page.goBack();
  await expect(stepOf(page, 2)).toContainText(`SMS не уйдёт: у «${guard.name}» не задан шлюз.`);
});

test("D17: у push те же поля вложения, что у письма", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Push с видео", {
    steps: [{ source: "ntf", action: "push", to: "admin", subject: "Тревога" }],
  });
  const step = stepOf(page);
  await field(step, "Вложение").selectOption("video");
  await step.getByRole("spinbutton", { name: /^Длина видео, с/ }).fill("15");
  await step.getByText("Ещё параметры").click();
  const agent = pick(await unitsOf(stand.url, "export"));
  await field(step, "Агент экспорта").selectOption(agent.uid);
  await step.getByRole("switch", { name: "Всё в одном уведомлении" }).click();
  await apply(page);
  const [saved] = await stepsOf(stand.url, "Push с видео");
  expect(saved).toMatchObject({ attach: "video", videoSec: 15, exportAgent: agent.uid, oneLetter: true });
});

test("D10: экспорт — агент и архив из списка, имя файла с переменными экспорта, поля по «До какого момента»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openWith(page, stand.url, "Экспорт по движению", {
    steps: [
      {
        type: "unitAction",
        action: "export",
        target: on(CAMERA),
        params: {},
      },
    ],
  });
  const step = stepOf(page);
  const agent = pick(await unitsOf(stand.url, "export"));
  const archive = await archiveOf(stand.url, CAMERA);
  await field(step, "Агент экспорта").selectOption(agent.uid);
  await field(step, "Архив").selectOption(archive.uid);
  const inFile = await names(varsOf(step, /^Имя файла/));
  expect(inFile).toEqual(
    expect.arrayContaining(["startTime", "finishTime", "startEvent", "finishEvent", "cameraName"]),
  );
  const fileName = step.getByRole("textbox", { name: /^Имя файла/ });
  await fileName.fill("{cameraName}_{startTime}");
  // Образец формата — без двоеточия; свой формат пример показывает готовым временем
  await expect(step).toContainText("{startTime@%Y-%m-%d_%H-%M-%S@}. %Y — год");
  await fileName.fill("Вход_{startTime@%Y-%m-%d_%H-%M@}");
  await expect(step).toContainText(/Пример: Вход_\d{4}-\d\d-\d\d_\d\d-\d\d/);
  await fileName.fill("{cameraName}_{startTime}");
  await step.getByRole("textbox", { name: /^Комментарий/ }).fill("Начало: {startEvent}");
  // Секунды — у выгрузки по времени; расписание — только у своего выбора
  await expect(step.getByRole("spinbutton", { name: /^Секунд до/ })).toBeVisible();
  const until = field(step, "До какого момента");
  await until.selectOption("schedule");
  await expect(step.getByRole("spinbutton", { name: /^Секунд до/ })).toHaveCount(0);
  await until.selectOption("time");
  await step.getByRole("spinbutton", { name: /^Секунд до/ }).fill("30");
  await apply(page);
  const [saved] = await stepsOf(stand.url, "Экспорт по движению");
  expect(saved?.["params"]).toEqual({
    until: "time",
    exportAgent: agent.uid,
    archive: archive.uid,
    fileName: "{cameraName}_{startTime}",
    comment: "Начало: {startEvent}",
    beforeSec: 30,
  });
});

test("F293: по слову «голос» находят звук на устройстве; файл выбирают из звуков динамика", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const speaker = pick((await unitsOf(stand.url, "spk")).filter((u) => Array.isArray(u.properties["audioFiles"])));
  const sounds = speaker.properties["audioFiles"] as { path: string; name?: string }[];
  // Звук без названия назван своим файлом
  const called = (s: { path: string; name?: string }) => s.name ?? s.path.split("\\").at(-1) ?? "";
  await openWith(page, stand.url, "Голос на складе", { steps: [mail] });
  await kindOf(page).click();
  await page.keyboard.type("голос");
  await expect(found(page, /^Голосовое сообщение от оператора/)).toBeVisible();
  await found(page, /^Воспроизвести звук на устройстве/).click();
  const step = stepOf(page);
  await step.getByRole("button", { name: /Выбрать|не выбран/i }).click();
  const units = page.getByRole("dialog", { name: /^Выбрать/ });
  await units.getByRole("textbox").fill(speaker.name);
  await units
    .getByRole("checkbox", { name: new RegExp(`^${speaker.name}`) })
    .first()
    .click();
  await units.getByRole("button", { name: "Готово" }).click();
  const file = field(step, "Звуковой файл");
  await expect(file.locator("option")).toContainText(sounds.map(called));
  await file.selectOption({ label: sounds.map(called)[0] ?? "" });
  // Сводка называет звук так же, как список, а срок говорит, что короткая фраза повторяется
  await expect(
    main(page)
      .locator(".bc-sum, .sub")
      .filter({ hasText: `«${sounds.map(called)[0]}»` }),
  ).not.toHaveCount(0);
  await field(step, "Закончить").selectOption({ label: "через заданное время" });
  await expect(step).toContainText("Файл повторяется, пока не пройдёт это время.");
  await field(step, "Закончить").selectOption({ label: "когда кончится файл" });
  await apply(page);
  const [saved] = await stepsOf(stand.url, "Голос на складе");
  expect(saved).toMatchObject({
    action: "play",
    target: { include: [{ uid: speaker.uid }] },
    params: { file: sounds[0]?.path },
  });
});

test("DX2: звук «через заданное время или после события» просит и секунды, и событие конца", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const speaker = pick((await unitsOf(stand.url, "spk")).filter((u) => Array.isArray(u.properties["audioFiles"])));
  const [sound] = speaker.properties["audioFiles"] as { path: string }[];
  const play = { type: "unitAction", action: "play", target: on(speaker.uid), params: { file: sound?.path } };
  await openWith(page, stand.url, "Сирена до события", { steps: [play] });
  const step = stepOf(page);
  await field(step, "Закончить").selectOption({ label: "через заданное время или после события" });
  await step.getByRole("spinbutton", { name: /^Секунд/ }).fill("45");
  await step.getByLabel("Добавить событие конца").selectOption({ label: "Детектор: огонь" });
  // Без объекта сервер ждёт событие самого динамика
  const camera = (await read<Unit>(`${stand.url}/units/${CAMERA}`)).name;
  await step.getByTitle("Объект, чьё событие кончает звук").click();
  const units = page.getByRole("dialog", { name: /^Выбрать/ });
  await units.getByRole("textbox").fill(camera);
  await units
    .getByRole("checkbox", { name: new RegExp(`^${camera}`) })
    .first()
    .click();
  await units.getByRole("button", { name: "Готово" }).click();
  await apply(page);
  const [saved] = await stepsOf(stand.url, "Сирена до события");
  expect(saved?.["params"]).toMatchObject({
    until: "timeOrEvent",
    seconds: 45,
    endEvents: [{ event: "fire", deviceId: CAMERA }],
  });
});

test("F283: у голоса оператора выбирают динамик", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Голос оператора", { steps: [mail] });
  await kindOf(page).selectOption("Голосовое сообщение от оператора");
  const step = stepOf(page);
  await step.getByRole("combobox", { name: /^Роль/ }).selectOption({ index: 1 });
  const speaker = pick(await unitsOf(stand.url, "spk"));
  await expect(field(step, "Динамик")).toContainText("Динамик выбирает оператор");
  await field(step, "Динамик").selectOption(speaker.uid);
  await apply(page);
  const [saved] = await stepsOf(stand.url, "Голос оператора");
  expect(saved).toMatchObject({ source: "client", action: "voice", speakerId: speaker.uid });
});

test("F283: агента экспорта удалили — правило называет поле, другой агент снимает ошибку", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const [gone, other] = await unitsOf(stand.url, "export");
  if (!gone || !other) throw new Error("в наборе demo нет двух агентов экспорта");
  const letter = { ...mail, attach: "video", exportAgent: gone.uid };
  // Правило открыто: об объектах, которые оно называет, сервер пишет странице, когда она о них попросила
  const watched = page.waitForResponse(
    (r) => r.url().endsWith("/watch") && (r.request().postData() ?? "").includes(gone.uid),
  );
  await openWith(page, stand.url, "Письмо от агента", { steps: [letter] });
  await watched;
  await remove(stand.url, gone);
  const said = "объекта из поля «Агент экспорта» больше нет";
  await expect(main(page)).toContainText(said);
  // Сводка говорит словами, а не идентификатором
  await expect(main(page)).toContainText("Агент экспорта: ⚠ удалено");
  await expect(main(page)).not.toContainText(gone.uid);
  // В окне шага поле под «Ещё параметры» стоит под прокруткой: окно показывает его и ошибку сразу
  await page.getByRole("radio", { name: "Схема", exact: true }).click();
  await page.locator(".rch-node").last().click();
  const dialog = page.getByRole("dialog", { name: "Шаг 1", exact: true });
  await expect(dialog.getByRole("status")).toContainText(said);
  await expect(dialog.getByRole("status")).toBeInViewport();
  await expect(field(dialog, "Агент экспорта")).toBeInViewport({ ratio: 1 });
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("radio", { name: "Список", exact: true }).click();
  // Агент без связи: правило примет его, но поле предупреждает
  const offline = (await unitsOf(stand.url, "export")).find((u) => u.status?.link === "offline");
  if (!offline) throw new Error("в наборе demo нет агента экспорта без связи");
  await field(stepOf(page), "Агент экспорта").selectOption(offline.uid);
  await expect(stepOf(page)).toContainText(`«${offline.name}»: нет связи.`);
  await field(stepOf(page), "Агент экспорта").selectOption("");
  await expect(stepOf(page)).not.toContainText("нет связи.");
  await field(stepOf(page), "Агент экспорта").selectOption(other.uid);
  await expect(main(page)).not.toContainText(said);
  await apply(page);
  expect((await stepsOf(stand.url, "Письмо от агента"))[0]).toMatchObject({ exportAgent: other.uid });
});

test("те же поля письма — в окне шага на схеме", async ({ page, openApp, stand }) => {
  await openApp();
  await openWith(page, stand.url, "Письмо на схеме", { steps: [mail] });
  await main(page).getByRole("radiogroup", { name: "Вид хода правила" }).getByRole("radio", { name: "Схема" }).click();
  await main(page)
    .locator(".rch-ed .rch-node")
    .filter({ hasText: /^1 Письмо/ })
    .click();
  const box = page.getByRole("dialog", { name: "Шаг 1", exact: true });
  await box.getByRole("combobox", { name: "Вложение", exact: true }).selectOption("snapshot");
  await expect(box.getByRole("combobox", { name: "Камера вложения", exact: true })).toBeVisible();
  // Длина и сдвиг — только у видео
  await expect(box.getByRole("spinbutton", { name: /^Длина видео/ })).toHaveCount(0);
  await box.getByRole("combobox", { name: "Камера вложения", exact: true }).selectOption(CAMERA);
  await box.getByRole("button", { name: "Изменить шаг" }).click();
  await apply(page);
  expect((await stepsOf(stand.url, "Письмо на схеме"))[0]).toEqual({
    ...mail,
    attach: "snapshot",
    attachCameraId: CAMERA,
  });
});

test("старое письмо с редкими полями: правка темы их не теряет, «Отменить» возвращает агента на экран", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const agent = pick(await unitsOf(stand.url, "export"));
  const old = { ...mail, attach: "video", videoSec: 30, videoOffsetSec: 10, exportAgent: agent.uid, oneLetter: true };
  await openWith(page, stand.url, "Старое письмо", { steps: [old] });
  const step = stepOf(page);
  // Редкое уже задано — блок раскрыт сам
  await expect(field(step, "Агент экспорта")).toHaveValue(agent.uid);
  await field(step, "Вложение").selectOption("none");
  await expect(field(step, "Агент экспорта")).toHaveCount(0);
  await main(page).getByRole("button", { name: "Отменить правку", exact: true }).click();
  await expect(field(step, "Агент экспорта")).toBeVisible();
  await expect(field(step, "Агент экспорта")).toHaveValue(agent.uid);
  await step.getByRole("textbox", { name: /^Тема/ }).fill("Ночь");
  await apply(page);
  expect(await stepsOf(stand.url, "Старое письмо")).toEqual([{ ...old, subject: "Ночь" }]);
});

test("SMS: пустой номер и удалённый оповещатель названы; удаление оповещателя называет правило", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const via = pick((await unitsOf(stand.url, "sms")).filter((u) => u.properties["enabled"] !== false));
  const sms = { source: "ntf", action: "sms", to: "+74950000000", text: "Тревога", notifier: via.uid };
  const watched = page.waitForResponse(
    (r) => r.url().endsWith("/watch") && (r.request().postData() ?? "").includes(via.uid),
  );
  await openWith(page, stand.url, "SMS дежурному", { steps: [sms] });
  await watched;
  const to = stepOf(page).getByRole("textbox", { name: /^Номер телефона/ });
  await to.fill("");
  await expect(main(page)).toContainText("не заполнено поле «Номер телефона»");
  await to.fill(sms.to);
  await expect(main(page)).not.toContainText("не заполнено поле");
  await remove(stand.url, via);
  await expect(main(page)).toContainText("объекта из поля «Оповещатель» больше нет");
});

test("часть серверов не ответила: объект, который не пришёл, удалённым не назван", async ({ page, openApp, stand }) => {
  await openApp();
  const agent = pick(await unitsOf(stand.url, "export"));
  // Ответ неполный: агента в нём нет, и сервер говорит, кто промолчал
  await page.route(
    (url) => url.pathname.endsWith("/units") && (url.searchParams.get("ids") ?? "").includes(agent.uid),
    async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { items: Unit[] };
      const items = body.items.filter((u) => u.uid !== agent.uid);
      await route.fulfill({ response: res, json: { ...body, items, unavailable: [{ what: "server", id: "s1" }] } });
    },
  );
  const read = page.waitForResponse((r) => (new URL(r.url()).searchParams.get("ids") ?? "").includes(agent.uid));
  await openWith(page, stand.url, "Письмо без связи", {
    steps: [{ ...mail, attach: "video", exportAgent: agent.uid }],
  });
  await read;
  await expect(field(stepOf(page), "Агент экспорта")).toBeVisible();
  await expect(main(page)).not.toContainText("больше нет");
  await expect(main(page)).not.toContainText("удалено");
});

test("экспорт по расписанию без расписания: причина видна, применить нельзя", async ({ page, openApp, stand }) => {
  await openApp();
  const shot = { type: "unitAction", action: "export", target: on(CAMERA), params: {} };
  await openWith(page, stand.url, "Экспорт ночью", { steps: [shot] });
  await field(stepOf(page), "До какого момента").selectOption("schedule");
  await expect(main(page)).toContainText("не заполнено поле «Время»");
  await stepOf(page).getByRole("combobox", { name: "Время", exact: true }).selectOption({ index: 1 });
  await expect(main(page)).not.toContainText("не заполнено поле");
  await apply(page);
  const [saved] = await stepsOf(stand.url, "Экспорт ночью");
  expect(saved?.["params"]).toMatchObject({ until: "schedule" });
});

test("система до 0.110.0: полей без описания нет среди чужих объектов, SMS и динамика на экране нет", async ({
  page,
  openApp,
  stand,
}) => {
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as {
      ruleActions: { source: string; action: string; fields: { id: string; schema?: object }[] }[];
    };
    const ruleActions = body.ruleActions
      .filter((a) => a.action !== "sms")
      .map((a) => ({
        ...a,
        fields: a.fields.filter((f) => f.id !== "speakerId").map((f) => ({ ...f, schema: undefined })),
      }));
    await route.fulfill({ response: res, json: { ...body, ruleActions } });
  });
  await openApp();
  await openWith(page, stand.url, "Письмо прежней системы", { steps: [mail] });
  const mails = await unitsOf(stand.url, "email");
  const via = field(stepOf(page), "Оповещатель");
  await expect(via.locator("option")).toHaveCount(mails.length + 1);
  for (const { name } of mails) await expect(via).toContainText(name);
  await expect(kindOf(page).locator("option", { hasText: "Отправить SMS" })).toHaveCount(0);
  await kindOf(page).selectOption("Голосовое сообщение от оператора");
  await expect(stepOf(page).getByRole("combobox", { name: /^Роль/ })).toBeVisible();
  await expect(field(stepOf(page), "Динамик")).toHaveCount(0);
});

test("DX1: пробный запуск ставит в текст имя камеры и её сервер, а чего не знает — называет пояснением", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const [camera, server] = await Promise.all([CAMERA, SERVER].map((uid) => read<Unit>(`${stand.url}/units/${uid}`)));
  const subject = "{cameraLabel}, {cameraNode}: {plate}";
  await openWith(page, stand.url, "Номер в письме", {
    triggers: PLATE,
    steps: [{ ...mail, subject, attach: "video" }],
  });
  await page.getByRole("button", { name: "Пробный запуск…" }).click();
  await page.getByRole("button", { name: "Запустить пробно" }).click();
  const said = `«${camera?.name}, ${server?.name}: ‹Распознанный номер автомобиля›»`;
  await expect(page.getByRole("dialog")).toContainText(`${said} · Вложение: видео`);
  await expect(page.getByRole("dialog")).not.toContainText("{cameraNode}");
});
