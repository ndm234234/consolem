import type { Page } from "@playwright/test";
import { type Api, expect, test, type Unit } from "./goal.ts";

// Цели пользователя (прототип 199): «на время ремонта выключить камеру, сама она включиться не должна», «запустить обход
// поворотной камеры», «передать голос дежурного с микрофона на динамик, пока его не остановят», «показать оператору
// парковку на карте в нужном месте». Путь — весь на схеме. Итог — правило на сервере.
test.use({ look: "asIs" });

interface Step {
  action?: string;
  target?: { include: { uid?: string }[] } | null;
  params?: Record<string, unknown>;
}
interface Rule {
  id: string;
  version: string;
  name: string;
  steps: Step[];
}
const rulesOf = async (api: Api) => (await api.get<{ items: Rule[] }>("/rules")).items;
const window = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const step = (page: Page) => window(page, "Новый шаг 1");
/** Объекты с неповторимым именем: человек находит такой поиском */
const alone = (list: readonly Unit[]) => list.filter((u) => list.filter((x) => x.name === u.name).length === 1);
const cameras = (api: Api) => api.units("implements=vms.camera/1&limit=200");
/** Параметры команды у вида объекта: чего система не объявила, того цель не просит */
async function paramsOf(api: Api, kind: string | undefined, action: string) {
  const found = (await api.kinds()).find((k) => k.kind === kind)?.actions?.find((a) => a.id === action);
  return found?.ruleAction ? (found.params?.properties ?? {}) : undefined;
}
/** Новое выключенное правило: на чужом сервере камеры и динамики настоящие */
async function start(page: Page, api: Api, go: () => Promise<void>, word: string) {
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
  await wizard.getByRole("radio", { name: /^Вручную/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill(name);
  await page.getByRole("radio", { name: "Выключено" }).click();
  return name;
}
async function add(page: Page, option: string, unit?: Unit) {
  await page.locator("#main").getByRole("combobox", { name: "Добавить действие", exact: true }).selectOption(option);
  if (!unit) return;
  await step(page)
    .getByRole("button", { name: /^Выб(рать|ерите)/ })
    .first()
    .click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(unit.name);
  await pick
    .getByRole("checkbox")
    .filter({ has: page.getByText(unit.name, { exact: true }) })
    .first()
    .click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await expect(step(page)).toContainText(unit.name);
}
/** Добавить шаг, применить правило и прочитать его шаг с сервера */
async function save(page: Page, api: Api, name: string) {
  await step(page).getByRole("button", { name: "Добавить шаг" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const read = async () => (await rulesOf(api)).find((r) => r.name === name)?.steps;
  await expect.poll(read).toHaveLength(1);
  return (await read())?.[0];
}
const field = (page: Page, name: string) => step(page).getByRole("combobox", { name, exact: true });

test.beforeEach(({ api }) => api.need("listRules", "createRule", "deleteObjects"));

test("на время ремонта правило выключает камеру без срока", async ({ page, api, go }) => {
  const [camera] = alone(await cameras(api));
  api.absent(!camera, "нет камеры с неповторимым именем");
  api.absent(!(await paramsOf(api, camera?.kind, "disable")), "правило не умеет выключать камеру");
  if (!camera) return;
  const name = await start(page, api, go, "Ремонт");
  await add(page, "u:disable", camera);
  await step(page).getByRole("checkbox", { name: "без срока" }).check();
  const now = await save(page, api, name);
  expect(now).toMatchObject({ action: "disable", target: { include: [{ uid: camera.uid }] } });
  expect(now?.params ?? {}).not.toHaveProperty("minutes");
});

test("правило запускает обход поворотной камеры", async ({ page, api, go }) => {
  interface Tour {
    id: string;
    name: string;
  }
  const toursOf = (u: Unit) => (u.properties["tours"] as Tour[] | undefined) ?? [];
  const camera = alone(await cameras(api)).find((u) => toursOf(u).length);
  const [tour] = camera ? toursOf(camera) : [];
  api.absent(!camera || !tour, "нет камеры с обходом");
  api.absent(!(await paramsOf(api, camera?.kind, "ptz.tour")), "правило не умеет запускать обход");
  if (!camera || !tour) return;
  const name = await start(page, api, go, "Обход");
  await add(page, "u:ptz.tour", camera);
  await field(page, "Обход").selectOption({ label: tour.name });
  expect(await save(page, api, name)).toMatchObject({
    action: "ptz.tour",
    target: { include: [{ uid: camera.uid }] },
    params: { command: "start", tour: tour.id },
  });
});

test("голос дежурного идёт с микрофона на динамик, пока правило не остановит звук", async ({ page, api, go }) => {
  const [mic] = await api.units("kind=mic&limit=50");
  const speaker = alone(await api.units("implements=vms.talk/1&limit=200")).find((u) => u.kind !== "camera");
  const params = await paramsOf(api, speaker?.kind, "play");
  api.absent(!mic || !speaker, "нет микрофона или динамика");
  api.absent(!params?.["source"]?.enum?.includes("mic"), "динамик не умеет передавать звук с микрофона");
  if (!mic || !speaker) return;
  const name = await start(page, api, go, "Голос дежурного");
  await add(page, "u:play", speaker);
  await field(page, "Что воспроизвести").selectOption("mic");
  await field(page, "Микрофон").selectOption(mic.uid);
  await field(page, "Закончить").selectOption("stop");
  expect(await save(page, api, name)).toMatchObject({
    action: "play",
    target: { include: [{ uid: speaker.uid }] },
    params: { source: "mic", micId: mic.uid, until: "stop" },
  });
});

test("оператор видит парковку на карте в нужном месте", async ({ page, api, go }) => {
  const map = (await api.units("kind=monitor.map&limit=200")).find((u) => u.properties["mapType"] === "geo");
  const { ruleActions = [] } = await api.reference();
  const view = ruleActions.find((a) => a.source === "client" && a.action === "view");
  api.absent(!map, "нет карты местности");
  api.absent(!view?.fields?.some((f) => f.id === "lat"), "правило не умеет открывать карту в нужном месте");
  if (!map) return;
  const name = await start(page, api, go, "Парковка на карте");
  await add(page, "s:client.view");
  await step(page).getByRole("combobox").filter({ hasText: "карт" }).first().selectOption("map");
  await field(page, "Карта").selectOption(map.uid);
  const number = (label: string) => step(page).getByRole("spinbutton", { name: label });
  await number("Широта").fill("55.7601");
  await number("Долгота").fill("37.6187");
  await number("Масштаб").fill("17");
  const role = step(page).getByRole("combobox", { name: /^Роль|^Кому|^У кого/ });
  await role.selectOption({ index: 1 });
  expect(await save(page, api, name)).toMatchObject({
    action: "view",
    view: "map",
    mapId: map.uid,
    lat: 55.7601,
    lon: 37.6187,
    zoom: 17,
  });
});
