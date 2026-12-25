import type { Page } from "@playwright/test";
import { type Api, expect, test, type Unit } from "./goal.ts";

// Цели пользователя (проход за человека, прототип 192): «камера распознала номер — охране письмо с номером и видео с
// другой камеры», «у камеры пропала связь — дежурному SMS с её именем», «движение — динамик говорит записанную фразу»,
// «движение — видео само сохраняется в файл с понятным именем». Путь — весь на схеме. Итог — правило на сервере.
test.use({ look: "asIs" });

type Target = { include: { uid?: string }[]; fromEvent?: boolean } | null;
interface Rule {
  id: string;
  version: string;
  name: string;
  triggers: { event: string; target?: Target }[];
  steps: { source?: string; action?: string; target?: Target; params?: Record<string, unknown> }[];
}
const rulesOf = async (api: Api) => (await api.get<{ items: Rule[] }>("/rules")).items;
const window = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const box = (page: Page, name: string) => window(page, "Новый шаг 1").getByRole("combobox", { name, exact: true });
const input = (page: Page, name: RegExp) => window(page, "Новый шаг 1").getByRole("textbox", { name });

/** Объект с неповторимым именем: человек находит его поиском */
const alone = (list: readonly Unit[], fits: (u: Unit) => boolean = () => true) =>
  list.find((u) => fits(u) && list.filter((x) => x.name.startsWith(u.name)).length === 1);
/** Выбрать объект в окне узла: найти по имени и отметить */
async function choose(page: Page, inside: string, unit: Unit) {
  await window(page, inside)
    .getByRole("button", { name: /^Выбрать/ })
    .first()
    .click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(unit.name);
  await pick
    .getByRole("checkbox", { name: new RegExp(`^${unit.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await expect(window(page, inside)).toContainText(unit.name);
}
/** Из чего собирают правило цели: событие вида камеры и действие каталога с этими полями. Не объявлено — пропуск */
async function offered(api: Api, camera: Unit, event: string, action?: string, fields: string[] = []) {
  const kind = (await api.kinds()).find((k) => k.kind === camera.kind);
  api.absent(!kind?.events?.some((e) => e.id === event && e.rule !== false), `нет события правила ${event}`);
  if (!action) return;
  const { ruleActions = [] } = await api.reference();
  const has = ruleActions.find((a) => `${a.source}.${a.action}` === action)?.fields?.map((f) => f.id);
  api.absent(!has || fields.some((f) => !has.includes(f)), `нет действия ${action} с полями: ${fields.join(", ")}`);
}
/** То же для действия объекта: вид unit объявил его действием правила с этими полями */
async function offeredBy(api: Api, unit: Unit, action: string, fields: string[]) {
  const kind = (await api.kinds()).find((k) => k.kind === unit.kind);
  const has = kind?.actions?.find((a) => a.id === action && a.ruleAction)?.params?.properties;
  api.absent(
    !has || fields.some((f) => !(f in has)),
    `нет действия ${unit.kind}.${action} с полями: ${fields.join(", ")}`,
  );
}
/** Переменные текста, которые система объявила (Reference.templateVars) */
async function variables(api: Api, ...names: string[]) {
  const { templateVars = [] } = await api.reference();
  const lacks = names.filter((n) => !templateVars.some((v) => v.name === n));
  api.absent(lacks.length > 0, `нет переменных текста: ${lacks.join(", ")}`);
}
/** Вставить переменную в текст кнопкой «{…}»: в списке её ищут по пояснению */
async function insert(page: Page, field: RegExp, name: string) {
  await page
    .locator(".rl-tplf")
    .filter({ has: page.getByRole("textbox", { name: field }) })
    .getByRole("combobox", { name: "Вставить переменную" })
    .selectOption(name);
  await expect(input(page, field)).toHaveValue(new RegExp(`\\{${name}\\}`));
}
/** Новое выключенное правило с событием камеры: на чужом сервере письма и звук настоящие */
async function start(page: Page, api: Api, go: () => Promise<void>, word: string, event: string, camera: Unit) {
  const name = api.mark(word);
  await api.removeNew(
    "правило",
    () => rulesOf(api),
    (r) => r.id,
    (r) => r.name === name,
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );
  await go();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Правило", exact: true }).first().click();
  const wizard = window(page, "Новое правило");
  await wizard.getByRole("radio", { name: /^По событию/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill(name);
  await page.getByRole("radio", { name: "Выключено" }).click();
  const main = page.locator("#main");
  await main.getByRole("combobox", { name: "Добавить событие", exact: true }).selectOption({ label: event });
  await choose(page, "Новое событие 1", camera);
  await window(page, "Новое событие 1").getByRole("button", { name: "Добавить событие" }).click();
  return name;
}
const act = (page: Page, id: string) =>
  page.locator("#main").getByRole("combobox", { name: "Добавить действие", exact: true }).selectOption(id);
/** Добавить шаг, применить правило и прочитать его с сервера */
async function save(page: Page, api: Api, name: string) {
  await window(page, "Новый шаг 1").getByRole("button", { name: "Добавить шаг" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const read = async () => (await rulesOf(api)).find((r) => r.name === name);
  await expect.poll(read).toBeTruthy();
  return read();
}

test.beforeEach(({ api }) => api.need("listRules", "createRule", "deleteObjects"));

test("камера распознала номер — охране уходит письмо с номером и видео с другой камеры", async ({ page, api, go }) => {
  const cameras = await api.units("implements=vms.camera/1&limit=200");
  const source = alone(cameras);
  const other = alone(cameras, (u) => u.uid !== source?.uid);
  api.absent(!source || !other, "нет двух камер с неповторимыми именами");
  if (!source || !other) return;
  await offered(api, source, "lpr", "ntf.email", ["to", "subject", "attach", "attachCameraId"]);
  await variables(api, "plate");
  const name = await start(page, api, go, "Номер на въезде", "Детектор: номер", source);
  await act(page, "s:ntf.email");
  await input(page, /^Кому/).fill("ohrana@example.com");
  await input(page, /^Тема/).fill("Въезд: ");
  await insert(page, /^Тема/, "plate");
  await box(page, "Вложение").selectOption("video");
  await box(page, "Камера вложения").selectOption({ label: other.name });
  const rule = await save(page, api, name);
  expect(rule).toMatchObject({
    triggers: [{ event: "lpr", target: { include: [{ uid: source.uid }] } }],
    steps: [
      {
        action: "email",
        to: "ohrana@example.com",
        subject: "Въезд: {plate}",
        attach: "video",
        attachCameraId: other.uid,
      },
    ],
  });
});

test("у камеры пропала связь — дежурному уходит SMS с именем камеры", async ({ page, api, go }) => {
  const camera = alone(await api.units("implements=vms.camera/1&limit=200"));
  const via = await api.pick("sms", (u) => u.properties["enabled"] !== false && !!u.properties["gateway"]);
  api.absent(!camera, "нет камеры с неповторимым именем");
  if (!camera) return;
  await offered(api, camera, "device.lost", "ntf.sms", ["to", "text", "notifier"]);
  await variables(api, "камера");
  const name = await start(page, api, go, "Камера без связи", "Камера: нет связи", camera);
  await act(page, "s:ntf.sms");
  await box(page, "Оповещатель").selectOption(via.uid);
  await expect(window(page, "Новый шаг 1")).toContainText(`SMS уходит через «${via.name}»`);
  await input(page, /^Номер телефона/).fill("+74950001122");
  await input(page, /^Текст SMS/).fill("Нет связи: ");
  await insert(page, /^Текст SMS/, "камера");
  const rule = await save(page, api, name);
  expect(rule?.steps).toEqual([
    { source: "ntf", action: "sms", to: "+74950001122", text: "Нет связи: {камера}", notifier: via.uid },
  ]);
});

test("движение — динамик говорит записанную фразу полминуты", async ({ page, api, go }) => {
  interface Sound {
    path: string;
    name?: string;
  }
  const camera = alone(await api.units("implements=vms.camera/1&limit=200"));
  const speakers = await api.units("implements=vms.talk/1&limit=200");
  const soundsOf = (u: Unit) => (u.properties["audioFiles"] as Sound[] | undefined) ?? [];
  const speaker = speakers.find((u) => soundsOf(u).length);
  const sound = speaker && soundsOf(speaker)[0];
  api.absent(!camera || !sound, "нет камеры с неповторимым именем или динамика со звуками");
  if (!camera || !speaker || !sound) return;
  await offered(api, camera, "motion");
  await offeredBy(api, speaker, "play", ["file", "until", "seconds"]);
  const name = await start(page, api, go, "Голос на складе", "Детектор: движение", camera);
  await act(page, "u:play");
  await choose(page, "Новый шаг 1", speaker);
  await box(page, "Звуковой файл").selectOption(sound.path);
  await box(page, "Закончить").selectOption({ label: "через заданное время" });
  await window(page, "Новый шаг 1")
    .getByRole("spinbutton", { name: /^Секунд/ })
    .fill("30");
  const rule = await save(page, api, name);
  expect(rule?.steps).toMatchObject([
    {
      action: "play",
      target: { include: [{ uid: speaker.uid }] },
      params: { file: sound.path, until: "time", seconds: 30 },
    },
  ]);
});

test("движение — видео само сохраняется в файл, в имени которого камера и начало", async ({ page, api, go }) => {
  const camera = alone(await api.units("implements=vms.camera/1&limit=200"));
  const agent = await api.pick("export");
  api.absent(!camera, "нет камеры с неповторимым именем");
  if (!camera) return;
  await offered(api, camera, "motion");
  await offeredBy(api, camera, "export", ["exportAgent", "fileName"]);
  await variables(api, "cameraName", "startTime");
  api.absent(!(await api.reference()).ruleTargets?.fromEvent, "нет цели «объект события» (ruleTargets.fromEvent)");
  const name = await start(page, api, go, "Сохранить видео", "Детектор: движение", camera);
  // Чьё видео, не спрашивают: шаг сам берёт камеру события
  await act(page, "u:export");
  await box(page, "Агент экспорта").selectOption(agent.uid);
  await insert(page, /^Имя файла/, "cameraName");
  await insert(page, /^Имя файла/, "startTime");
  const rule = await save(page, api, name);
  expect(rule?.steps).toMatchObject([
    {
      action: "export",
      target: { fromEvent: true },
      params: { exportAgent: agent.uid, fileName: "{cameraName}{startTime}" },
    },
  ]);
});
