import type { Page } from "@playwright/test";
import { type Api, expect, test, type Unit } from "./goal.ts";

// Цели пользователя (прототип 197): «каждые 30 секунд писать минуту видео с камеры», «если запись не закончилась за
// полторы минуты — включить сирену», «ждать движения у любой из двух камер, сколько понадобится», «сирена звучит, пока
// у камеры не появится движение, но не дольше минуты». Путь — весь на схеме. Итог — правило на сервере.
test.use({ look: "asIs" });

type Target = { include: { uid?: string }[] } | null;
interface Trigger {
  event: string;
  target?: Target;
}
interface Step {
  control?: string;
  action?: string;
  sec?: number;
  noLimit?: boolean;
  target?: Target;
  params?: Record<string, unknown>;
  event?: Trigger;
  moreEvents?: Trigger[];
  yes?: Step[];
  no?: Step[];
}
interface Rule {
  id: string;
  version: string;
  name: string;
  runAt?: Record<string, unknown> | null;
  steps: Step[];
}
const rulesOf = async (api: Api) => (await api.get<{ items: Rule[] }>("/rules")).items;
/** Признак правил, который объявил сервер; нет его — цель на этом сервере не выполнить */
async function feature(api: Api, name: string) {
  const { ruleFeatures } = await api.get<{ ruleFeatures?: string[] }>("/reference");
  api.absent(!ruleFeatures?.includes(name), `сервер не объявил признак правил ${name}`);
}
const window = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const begins = (name: string) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
/** Объекты с неповторимым именем: человек находит такой поиском */
const alone = (list: readonly Unit[]) => list.filter((u) => list.filter((x) => x.name.startsWith(u.name)).length === 1);
/** Выбрать объект в окне узла: найти по имени и отметить */
async function choose(page: Page, inside: string, unit: Unit) {
  await window(page, inside)
    .getByRole("button", { name: /^Выб(рать|ерите)/ })
    .first()
    .click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(unit.name);
  await pick
    .getByRole("checkbox", { name: begins(unit.name) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await expect(window(page, inside)).toContainText(unit.name);
}
/** Новое выключенное правило: на чужом сервере запись и звук настоящие */
async function start(page: Page, api: Api, go: () => Promise<void>, word: string, how: RegExp) {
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
  await wizard.getByRole("radio", { name: how }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill(name);
  await page.getByRole("radio", { name: "Выключено" }).click();
  return name;
}
const act = (page: Page, option: string | { label: string }) =>
  page.locator("#main").getByRole("combobox", { name: "Добавить действие", exact: true }).selectOption(option);
const add = (page: Page, n: number) =>
  window(page, `Новый шаг ${String(n)}`)
    .getByRole("button", { name: "Добавить шаг" })
    .click();
/** «Записывать» эту камеру одну минуту — шагом n */
async function record(page: Page, n: number, camera: Unit) {
  await act(page, "u:record");
  const inside = `Новый шаг ${String(n)}`;
  await choose(page, inside, camera);
  await window(page, inside)
    .getByRole("spinbutton", { name: /^Минут/ })
    .fill("1");
  await add(page, n);
}
/** Применить правило и прочитать его с сервера */
async function save(page: Page, api: Api, name: string) {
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

test("каждые 30 секунд правило пишет минуту видео с камеры", async ({ page, api, go }) => {
  await feature(api, "everySec");
  const [camera] = alone(await api.units("implements=vms.camera/1&limit=200"));
  api.absent(!camera, "нет камеры с неповторимым именем");
  if (!camera) return;
  const name = await start(page, api, go, "Каждые полминуты", /^По расписанию|^По времени/);
  await page.locator("#main .rch-node").first().click();
  const launch = window(page, "Запуск");
  await launch.getByRole("radio", { name: "Через интервал" }).click();
  await launch.getByRole("spinbutton", { name: "Интервал" }).fill("30");
  await launch.getByRole("button", { name: "Изменить запуск" }).click();
  await record(page, 1, camera);
  expect(await save(page, api, name)).toMatchObject({
    runAt: { days: [1, 2, 3, 4, 5, 6, 7], time: "00:00", everySec: 30 },
    steps: [{ action: "record", target: { include: [{ uid: camera.uid }] } }],
  });
});

test("запись не закончилась за полторы минуты — правило пишет другую камеру", async ({ page, api, go }) => {
  await feature(api, "afterBranches");
  const [camera, other] = alone(await api.units("implements=vms.camera/1&limit=200"));
  api.absent(!camera || !other, "нет двух камер с неповторимыми именами");
  if (!camera || !other) return;
  const name = await start(page, api, go, "Запасная камера", /^Вручную/);
  await record(page, 1, camera);
  await act(page, { label: "Дождаться конца предыдущего шага" });
  await window(page, "Новый шаг 2").getByRole("spinbutton", { name: "не дольше" }).fill("1:30");
  await window(page, "Новый шаг 2")
    .getByRole("checkbox", { name: "разные действия: закончился и не закончился" })
    .check();
  await add(page, 2);
  const main = page.locator("#main");
  await expect(main.getByText("если не закончился вовремя")).toBeVisible();
  await main
    .getByRole("combobox", { name: /ветка «если не закончился вовремя»|2Б\.1|2б\.1/ })
    .first()
    .selectOption("u:record");
  const inside = page.getByRole("dialog", { name: /^Новый шаг 2/ });
  await inside
    .getByRole("button", { name: /^Выбрать/ })
    .first()
    .click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(other.name);
  await pick
    .getByRole("checkbox", { name: begins(other.name) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await inside.getByRole("spinbutton", { name: /^Минут/ }).fill("1");
  await inside.getByRole("button", { name: "Добавить шаг" }).click();
  expect((await save(page, api, name))?.steps).toMatchObject([
    { action: "record", target: { include: [{ uid: camera.uid }] } },
    {
      control: "after",
      sec: 90,
      yes: [],
      no: [{ action: "record", target: { include: [{ uid: other.uid }] } }],
    },
  ]);
});

test("правило ждёт движения у любой из двух камер, сколько понадобится", async ({ page, api, go }) => {
  await feature(api, "waitAny");
  await feature(api, "waitNoLimit");
  const [camera, other] = alone(await api.units("implements=vms.camera/1&limit=200"));
  api.absent(!camera || !other, "нет двух камер с неповторимыми именами");
  if (!camera || !other) return;
  const name = await start(page, api, go, "Любая камера", /^Вручную/);
  await act(page, { label: "Ждать событие" });
  const step = window(page, "Новый шаг 1");
  // Первое событие в новом шаге уже есть — «Детектор: движение»
  await choose(page, "Новый шаг 1", camera);
  await step
    .getByRole("combobox", { name: "Добавить событие", exact: true })
    .selectOption({ label: "Детектор: движение" });
  await choose(page, "Новый шаг 1", other);
  await step.getByRole("checkbox", { name: "без ограничения" }).check();
  await add(page, 1);
  await record(page, 2, camera);
  const rule = await save(page, api, name);
  expect(rule?.steps[0]).toMatchObject({
    control: "waitEvent",
    noLimit: true,
    event: { event: "motion", target: { include: [{ uid: camera.uid }] } },
    moreEvents: [{ event: "motion", target: { include: [{ uid: other.uid }] } }],
  });
});

test("сирена звучит до движения у камеры, но не дольше минуты", async ({ page, api, go }) => {
  interface Sound {
    path: string;
  }
  const soundsOf = (u: Unit) => (u.properties["audioFiles"] as Sound[] | undefined) ?? [];
  const [camera] = alone(await api.units("implements=vms.camera/1&limit=200"));
  const speaker = (await api.units("implements=vms.talk/1&limit=200")).find((u) => soundsOf(u).length);
  const sound = speaker && soundsOf(speaker)[0];
  const play = (await api.kinds()).find((k) => k.kind === speaker?.kind)?.actions?.find((a) => a.id === "play");
  api.absent(!camera || !sound, "нет камеры с неповторимым именем или динамика со звуками");
  api.absent(
    !play?.params?.properties?.["until"]?.enum?.includes("timeOrEvent"),
    "динамик не умеет закончить звук по времени или событию",
  );
  if (!camera || !speaker || !sound) return;
  const name = await start(page, api, go, "Сирена до движения", /^Вручную/);
  await act(page, "u:play");
  const step = window(page, "Новый шаг 1");
  await choose(page, "Новый шаг 1", speaker);
  await step.getByRole("combobox", { name: "Звуковой файл", exact: true }).selectOption(sound.path);
  await step
    .getByRole("combobox", { name: "Закончить", exact: true })
    .selectOption({ label: "через заданное время или после события" });
  await step.getByRole("spinbutton", { name: /^Секунд/ }).fill("60");
  await step
    .getByRole("combobox", { name: "Добавить событие конца", exact: true })
    .selectOption({ label: "Детектор: движение" });
  await step.getByRole("button", { name: "Выберите объект" }).click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(camera.name);
  await pick
    .getByRole("checkbox", { name: begins(camera.name) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await add(page, 1);
  expect((await save(page, api, name))?.steps).toMatchObject([
    {
      action: "play",
      target: { include: [{ uid: speaker.uid }] },
      params: {
        file: sound.path,
        until: "timeOrEvent",
        seconds: 60,
        endEvents: [{ event: "motion", deviceId: camera.uid }],
      },
    },
  ]);
});
