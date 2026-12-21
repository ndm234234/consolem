import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
const CAMERA = "30000041-0000-4000-8000-000000000000";
const WALL_RULE = "70000009-0000-4000-8000-000000000000";
/** «Аудитория 1» и «Аудитория 2» */
const HALLS = ["30000272-0000-4000-8000-000000000000", "30000273-0000-4000-8000-000000000000"];

interface Unit {
  name: string;
  parentId: string | null;
  properties: Record<string, unknown>;
}
interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  windowSec: number;
  whenLogic?: string;
  triggers: { event: string; match: { detector: string }; target: { include: { uid: string }[] } }[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const childrenOf = async (url: string, uid: string) =>
  (await read<{ items: Unit[] }>(`${url}/units?parentId=${uid}`)).items;
const next = (page: Page) => page.getByRole("button", { name: "Далее" }).click();

async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  const box = await page.getByRole("application").boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 4 });
  await page.mouse.up();
}

const rulesOf = async (url: string) => (await read<{ items: Rule[] }>(`${url}/rules`)).items;
/** Правила, которых не было. У события: hears — его камеры, kind и at — вид и камера детектора из match.detector. */
async function freshRules(url: string, before: readonly Rule[]) {
  const known = new Set(before.map((r) => r.id));
  const fresh = (await rulesOf(url)).filter((r) => !known.has(r.id));
  const heard = async ({ event, match, target }: Rule["triggers"][number]) => {
    const { parentId, properties } = await read<Unit>(`${url}/units/${match.detector}`);
    return { event, hears: target.include.map((x) => x.uid), kind: properties["analyticsKind"], at: parentId };
  };
  return Promise.all(fresh.map(async (r) => ({ ...r, triggers: await Promise.all(r.triggers.map(heard)) })));
}
const stoppedAt = (camera: string) => ({ event: "other", hears: [camera], kind: "stoppedObject", at: camera });

/** Вид детектора: имя — первый текст строки, под ним — описание (прототип 152), поэтому имя радиокнопки длиннее. */
const kindRadio = (page: Page, name: string) =>
  page
    .locator(
      `xpath=//*[contains(concat(' ', normalize-space(@class), ' '), ' cp-det ')]` +
        `[.//*[contains(@class, 'cp-det-nm')][normalize-space(text()[1]) = '${name}']]`,
    )
    .getByRole("radio");

test("мастер на одну камеру: движение с зоной и правилом", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  // Трекеры мастер не предлагает, как старая консоль
  await expect(page.getByRole("radio", { name: "Трекер объектов" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Нейросетевой трекер" })).toHaveCount(0);
  await kindRadio(page, "Движение").check();
  await next(page);
  await drag(page, [0.2, 0.2], [0.6, 0.6]);
  await page.getByRole("slider", { name: "Чувствительность" }).fill("33");
  await next(page);
  await page.getByRole("radio", { name: /Записывать и поднять тревогу/ }).check();
  await next(page);
  await page.getByRole("button", { name: "Создать 1 детектор" }).click();
  await expect(page.getByText("Создан 1 детектор")).toBeVisible();
  await expect(page.getByText("Правило создано")).toBeVisible();
  await expect(page.locator("main .it", { hasText: "Движение" }).first()).toBeVisible();

  const made = (await childrenOf(stand.url, CAMERA)).find((u) => u.name === "Движение");
  expect(made?.properties).toMatchObject({ detectorKind: "motion", sensitivity: 33, enabled: true });
  expect(made?.properties["zone"]).toMatchObject({ shape: "rect" });
  const { items } = await read<{ items: { name: string; triggers: unknown[]; steps: { action: string }[] }[] }>(
    `${stand.url}/rules`,
  );
  const rule = items.find((r) => r.name === "Движение — запись и тревога");
  expect(rule?.steps.map((s) => s.action)).toEqual(["record", "alarm"]);
  expect(JSON.stringify(rule?.triggers)).toContain(CAMERA);
});

test("мастер: многоугольник и правило, настроенное подробно", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await kindRadio(page, "Движение").check();
  await next(page);
  await page.getByRole("button", { name: "Полигон" }).click();
  const frame = page.getByRole("application");
  for (const [x, y] of [
    [0.2, 0.2],
    [0.7, 0.2],
    [0.5, 0.7],
  ] as const) {
    const box = await frame.boundingBox();
    await frame.click({ position: { x: x * (box?.width ?? 0), y: y * (box?.height ?? 0) } });
  }
  await page.getByRole("button", { name: "Замкнуть" }).click();
  await expect(page.getByText("Зона: Полигон, 3 точки")).toBeVisible();
  await next(page);
  await page.getByRole("button", { name: /^Настроить подробно/ }).click();
  await page.getByLabel("Добавить условие").selectOption({ label: "Время" });
  await page.getByText("Сначала «Только журнал»").click();
  await page.getByRole("button", { name: "Вернуться к простому виду" }).click();
  await expect(page.getByRole("radio", { name: /^Своё правило/ })).toBeChecked();
  await page.getByRole("button", { name: /^Настроить подробно/ }).click();
  await page.locator(".rl-row").first().getByRole("button").last().click();
  await next(page);
  await expect(page.getByText(/только журнал$/)).toBeVisible();
  await page.getByRole("button", { name: "Создать 1 детектор и правило" }).click();
  await expect(page.getByText("Правило создано")).toBeVisible();
  const { items } = await read<{ items: { name: string; logOnly: boolean }[] }>(`${stand.url}/rules`);
  expect(items.find((i) => i.name.startsWith("Движение — ") && i.logOnly)?.logOnly).toBe(true);
});

test("мастер на много камер: черновик переживает перезагрузку, зона — всем, камеры — в правило", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page.locator("main").getByRole("button", { name: "Добавить детекторы" }).click();
  await kindRadio(page, "Движение").check();
  await next(page);
  await page.getByPlaceholder("Имя, IP, модель, сервер…").fill("Аудитория");
  await page.getByText(/^Выбрать подходящие/).click();
  await page.getByRole("button", { name: "Закрыть: черновик сохранится" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await next(page);
  await drag(page, [0.2, 0.2], [0.8, 0.5]);
  await page.getByRole("button", { name: /^Такую же остальным/ }).click();
  await page.getByRole("radio", { name: /Добавить к правилу/ }).check();
  await page.getByLabel("Правило", { exact: true }).selectOption({ label: "Вход на видеостене по движению" });
  await next(page);
  await expect(page.getByText("копия").first()).toBeVisible();
  await page.getByRole("button", { name: /^Создать \d+ детектор/ }).click();
  await expect(page.getByText(/^Создано \d детектора/)).toBeVisible();
  await expect(page.getByText("Камеры добавлены к правилу «Вход на видеостене по движению»")).toBeVisible();
  const { triggers } = await read<{ triggers: { target: { include: { uid: string }[] } }[] }>(
    `${stand.url}/rules/${WALL_RULE}`,
  );
  const cameras = (triggers[0]?.target.include ?? []).map((x) => x.uid).slice(1);
  expect(cameras.length).toBeGreaterThan(1);
  for (const uid of cameras) {
    const motion = (await childrenOf(stand.url, uid)).find((u) => u.properties["detectorKind"] === "motion");
    expect(motion?.properties["zone"]).toMatchObject({ shape: "rect" });
  }
});

test("мастер: сервер отказал — черновик остаётся, отмена спрашивает", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.route("**/operations*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 403,
          contentType: "application/problem+json",
          body: JSON.stringify({ type: "about:blank", title: "x", status: 403, code: "FORBIDDEN" }),
        })
      : route.fallback(),
  );
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await page.getByRole("radio", { name: /^Тепловая карта/ }).check();
  await next(page);
  // Событий у детектора нет: шаг «Правило» недоступен
  await expect(page.getByRole("button", { name: "Правило" })).toBeDisabled();
  await next(page);
  await page.getByRole("button", { name: "Создать 1 детектор" }).click();
  await expect(page.locator(".toast-t").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Создать 1 детектор" })).toBeVisible();
  await page.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("button", { name: "Удалить черновик" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("мастер на большой системе: камеры читает частью, остальные находит сервер", async ({ page, openApp, stand }) => {
  // Ожидания ниже — до 45 с, а предел теста локально 30 с
  test.setTimeout(90_000);
  await openApp();
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "large", freezeClock: false }),
  });
  await page.reload();
  const asked: URL[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/units?")) asked.push(new URL(r.url()));
  });
  // Числа срезов сдвигают кнопки: нажать после них. Детекторы консоль считает частями, запрос за запросом
  await expect(page.locator(".ph").getByRole("button", { name: /^Детекторы \d/ })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator(".ph").getByRole("button", { name: /^Камеры ≈/ })).toBeVisible();
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page.getByRole("button", { name: "Добавить детекторы" }).first().click();
  await kindRadio(page, "Движение").check();
  await next(page);
  await expect(page.getByText("Консоль показывает не все")).toBeVisible();
  // В мастере первые 500
  const { items } = await read<{ items: Unit[] }>(`${stand.url}/units?implements=vms.camera/1&limit=1000`);
  const far = items.at(-1)?.name ?? "";
  await expect(page.getByText(far)).toHaveCount(0);
  await page.getByPlaceholder("Имя, IP, модель, сервер…").fill(far);
  // Стенд просматривает всю систему частями, запрос за запросом: на медленной машине это долго
  await page.getByRole("checkbox", { name: far }).first().check({ timeout: 45_000 });
  await page.getByPlaceholder("Имя, IP, модель, сервер…").fill("");
  await next(page);
  await expect(page.getByText("1 детектор").first()).toBeVisible();
  const whole = asked.filter((u) => u.searchParams.get("implements") === "vms.camera/1" && !u.searchParams.has("q"));
  expect(whole).toHaveLength(1);
});

test("мастер: одноимённые папки разных доменов — разные пункты; созданное сразу в таблице, тост называет правило", async ({
  page,
  openApp,
}) => {
  await openApp();
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page
    .locator("main")
    .getByRole("button", { name: /^Фильтр списка/ })
    .click();
  const all = page.locator("main .bk-scope-h .stchip").first();
  await expect(all).toHaveText(/47/);
  await page.locator("main").getByRole("button", { name: "Добавить детекторы" }).click();
  await kindRadio(page, "Пересечение линии").check();
  await next(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Фильтр списка/ })
    .click();
  // Папок бывает двести: вместо чипов — поле с поиском. Одноимённые различает домен
  await page.getByRole("dialog").getByRole("combobox", { name: "папки" }).fill("Входные группы");
  const same = page.getByRole("option", { name: /^Входные группы/ });
  await expect(same).toHaveCount(2);
  expect(new Set(await same.allTextContents()).size).toBe(2);
  await page.keyboard.press("Escape");
  await expect(same).toHaveCount(0);
  await page.getByPlaceholder("Имя, IP, модель, сервер…").fill("Аудитория");
  await page.getByText(/^Выбрать подходящие/).click();
  await next(page);
  await drag(page, [0.2, 0.5], [0.8, 0.5]);
  await page.getByRole("button", { name: /^Такую же остальным/ }).click();
  await next(page);
  const create = page.getByRole("button", { name: /^Создать \d+ детектор/ });
  const n = Number(/\d+/.exec((await create.textContent()) ?? "")?.[0]);
  await create.click();
  await expect(page.getByText("Правило создано: «Пересечение линии — записывать»")).toBeVisible();
  await expect(all).toHaveText(new RegExp(String(47 + n)));
});

/** Детектор остановившегося объекта на двух камерах: мастер из среза «Детекторы» до шага «Проверка». */
async function stoppedOnTwo(page: Page) {
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page.locator("main").getByRole("button", { name: "Добавить детекторы" }).click();
  await kindRadio(page, "Детектор остановившегося объекта").check();
  await next(page);
  await page.getByPlaceholder("Имя, IP, модель, сервер…").fill("Аудитория");
  await page.getByText(/^Выбрать подходящие/).click();
  await next(page);
  await next(page);
  await expect(page.getByRole("radio", { name: /Записывать и поднять тревогу/ })).toBeChecked();
  await next(page);
}

test("мастер: событие other на двух камерах — одно правило, его запускает любой из новых детекторов", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const before = await rulesOf(stand.url);
  await stoppedOnTwo(page);
  await page.getByRole("button", { name: "Создать 2 детектора и правило" }).click();
  await expect(page.getByText("Создано 2 детектора")).toBeVisible();
  await expect(page.getByText("Правило создано: «Детектор остановившегося объекта — запись и тревога»")).toBeVisible();
  const [rule, ...others] = await freshRules(stand.url, before);
  expect(others).toEqual([]);
  expect(rule).toMatchObject({ enabled: true, whenLogic: "any", windowSec: 0, triggers: HALLS.map(stoppedAt) });
});

test("мастер: система не запускает правило любым из событий — по правилу на каждый новый детектор", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture: "demo",
      freezeClock: false,
      fixturePatch: { reference: { ruleFeatures: [] } },
    }),
  });
  await page.reload();
  const before = await rulesOf(stand.url);
  await stoppedOnTwo(page);
  await expect(page.getByText(/по правилу на каждую из 2 камер: Аудитория 1, Аудитория 2/)).toBeVisible();
  await expect(page.getByText(/поэтому каждое правило будет слушать один новый детектор/)).toBeVisible();
  await page.getByRole("button", { name: "Создать 2 детектора и 2 правила" }).click();
  await expect(page.getByText("Создано 2 детектора")).toBeVisible();
  await expect(page.getByText("Правил создано: 2")).toBeVisible();
  const rules = await freshRules(stand.url, before);
  // Камера — в начале имени: конец дерево обрежет, и правила не различить
  expect(rules.map(({ name, enabled, triggers }) => ({ name, enabled, triggers }))).toEqual(
    HALLS.map((camera, i) => ({
      name: `Аудитория ${String(i + 1)}: Детектор остановившегося объекта — запись и тревога`,
      enabled: true,
      triggers: [stoppedAt(camera)],
    })),
  );
});
