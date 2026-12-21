import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Отказ правила — строка отчёта операции (идея И-32, прототип 182). Отказывает сам сервер: тест портит тело запроса.
test.use({ ui: "new" });

type Body = Record<string, unknown>;
interface Named {
  id: string;
  name: string;
  triggers: { match: Body }[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rulesOf = async (url: string) => (await read<{ items: Named[] }>(`${url}/rules`)).items;
const detectorsOf = async (url: string) =>
  (await read<{ items: { properties: Body }[] }>(`${url}/units?profile=vms.detector/1&limit=500`)).items.filter(
    (u) => u.properties["analyticsKind"] === "stoppedObject",
  ).length;

/** Правило номер n уходит на сервер негодным, один раз. */
async function spoil(page: Page, n: number, how: (rule: Body) => Body) {
  let seen = 0;
  await page.route(/\/rules$/, async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || ++seen !== n) return route.fallback();
    return route.continue({ postData: JSON.stringify(how(request.postDataJSON() as Body)) });
  });
}
async function twoStopped(page: Page, kind = /^Детектор остановившегося объекта/) {
  const next = () => page.getByRole("button", { name: "Далее" }).click();
  await page
    .locator(".ph")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await page.locator("main").getByRole("button", { name: "Добавить детекторы" }).click();
  await page.getByRole("radio", { name: kind }).check();
  await next();
  await page.getByPlaceholder("Имя, IP, модель, сервер…").fill("Аудитория");
  await page.getByText(/^Выбрать подходящие/).click();
  await next();
  await next();
  await next();
  await page.getByRole("button", { name: /^Создать 2 детектора и / }).click();
}
const report = (page: Page) => page.getByRole("dialog", { name: /^Отчёт · Добавить детекторы/ });
const ruleRow = (page: Page) => report(page).getByRole("row", { name: /Создать правило/ });
const noAny = async (url: string) =>
  fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture: "demo",
      freezeClock: false,
      fixturePatch: { reference: { ruleFeatures: [] } },
    }),
  });

/** Второй детектор сервер не создаёт: в запросе у него пустое имя. Повтор уходит с правильным телом. */
async function refuseSecond(page: Page) {
  let good: unknown;
  await page.route(/\/operations(\?|$)/, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.fallback();
    const body = request.postDataJSON() as { idempotencyKey: unknown; items: { createUnit: Body }[] };
    good = { ...body, idempotencyKey: `${String(body.idempotencyKey)}-2`, items: body.items.slice(1) };
    const items = body.items.map((x, i) => (i === 1 ? { ...x, createUnit: { ...x.createUnit, name: "" } } : x));
    return route.continue({ postData: JSON.stringify({ ...body, items }) });
  });
  await page.route(/\/retry-failed/, async (route) => {
    const url = new URL(route.request().url());
    const answer = await route.fetch({
      url: `${url.origin}/operations`,
      headers: { ...(await route.request().allHeaders()), "content-type": "application/json" },
      postData: JSON.stringify(good),
    });
    return route.fulfill({ response: answer });
  });
}

test("отказ правила: отчёт открывается сам и называет причину, повтор создаёт одно правило", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const before = await rulesOf(stand.url);
  const detectors = await detectorsOf(stand.url);
  await spoil(page, 1, (rule) => ({ ...rule, whenLogic: undefined }));
  await twoStopped(page);
  await expect(report(page)).toContainText("применено 2 · не удалось 1");
  const row = ruleRow(page);
  await expect(row).toContainText("Детектор остановившегося объекта — запись и тревога");
  await expect(row).toContainText("не применено");
  await expect(row).toContainText("Сервер не принял правило. Не задано окно событий");
  // Правила нет — открывать нечего; в дереве его тоже не показать
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(report(page).getByRole("button", { name: "Показать в дереве" })).toBeDisabled();
  expect(await rulesOf(stand.url)).toHaveLength(before.length);

  await report(page).getByRole("button", { name: "Повторить неудачные (1)" }).click();
  await expect(report(page)).toContainText("повтор: применено 1");
  await expect(ruleRow(page).getByRole("cell", { name: "применено", exact: true })).toBeVisible();
  expect(await rulesOf(stand.url)).toHaveLength(before.length + 1);
  expect(await detectorsOf(stand.url)).toBe(detectors + 2);
});

test("часть правил создана: у созданного — ссылка на него, у отказа — причина", async ({ page, openApp, stand }) => {
  await openApp();
  await noAny(stand.url);
  await page.reload();
  const before = new Set((await rulesOf(stand.url)).map((r) => r.id));
  await spoil(page, 2, (rule) => ({ ...rule, steps: [] }));
  await twoStopped(page);
  await expect(report(page)).toContainText("применено 3 · не удалось 1");
  await expect(report(page).getByRole("row", { name: /^Аудитория 2: / })).toContainText("Нет ни одного действия");
  await report(page)
    .getByRole("button", { name: /^Применено/ })
    .click();
  const fresh = (await rulesOf(stand.url)).filter((r) => !before.has(r.id));
  expect(fresh.map((r) => r.name)).toEqual(["Аудитория 1: Детектор остановившегося объекта — запись и тревога"]);
  await report(page)
    .getByRole("button", { name: /^Аудитория 1: / })
    .click();
  await expect(report(page)).toBeHidden();
  await expect(
    page
      .locator("main")
      .getByText(fresh[0]?.name ?? "")
      .first(),
  ).toBeVisible();
});

test("всё создано: отчёт сам не открывается, в нём есть и правило", async ({ page, openApp }) => {
  await openApp();
  await twoStopped(page);
  await expect(page.getByText("Создано 2 детектора")).toBeVisible();
  await expect(page.getByText(/^Правило создано: /)).toBeVisible();
  await expect(report(page)).toBeHidden();
  await page.locator("#hdStatus").getByRole("button", { name: /Отчёт/ }).click();
  await expect(report(page)).toContainText("применено 3");
  await expect(
    report(page).getByRole("button", { name: "Детектор остановившегося объекта — запись и тревога" }),
  ).toBeVisible();
});

test("детектор не создан: правило слушает остальные и говорит об этом, повтор добавляет в него новый детектор", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const before = new Set((await rulesOf(stand.url)).map((r) => r.id));
  const fresh = async () => (await rulesOf(stand.url)).filter((r) => !before.has(r.id));
  await refuseSecond(page);
  await twoStopped(page);
  await expect(report(page)).toContainText("применено 2 · не удалось 1");
  await report(page)
    .getByRole("button", { name: /^Применено/ })
    .click();
  await expect(ruleRow(page)).toContainText("Правило слушает 1 из 2 детекторов");
  expect((await fresh()).map((r) => r.triggers.length)).toEqual([1]);

  await report(page)
    .getByRole("button", { name: /^Повторить неудачные/ })
    .click();
  await expect(report(page)).toContainText("повтор: применено 2");
  await expect(ruleRow(page)).not.toContainText("слушает");
  const [rule, ...more] = await fresh();
  expect(more).toEqual([]);
  expect(new Set(rule?.triggers.map((x) => x.match["detector"])).size).toBe(2);
});

test("правило на каждый детектор: у несозданного детектора причина названа, повтор создаёт и правило", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await noAny(stand.url);
  await page.reload();
  const before = (await rulesOf(stand.url)).length;
  await refuseSecond(page);
  await twoStopped(page);
  await expect(report(page).getByRole("row", { name: /^Аудитория 2: / })).toContainText("Детектор не создан");
  expect(await rulesOf(stand.url)).toHaveLength(before + 1);
  await report(page)
    .getByRole("button", { name: /^Повторить неудачные/ })
    .click();
  await expect(report(page)).toContainText("повтор: применено 2");
  expect(await rulesOf(stand.url)).toHaveLength(before + 2);
});

test("ответ о правиле потерялся: повтор находит его и второго не создаёт", async ({ page, openApp, stand }) => {
  await openApp();
  const before = (await rulesOf(stand.url)).length;
  let lost = false;
  await page.route(/\/rules(\?|$)/, async (route) => {
    if (route.request().method() === "POST" && !lost) {
      await route.fetch();
      lost = true;
      return route.abort();
    }
    return lost ? route.abort() : route.fallback();
  });
  await twoStopped(page);
  await expect(report(page)).toContainText("применено 2 · не удалось 1");
  expect(await rulesOf(stand.url)).toHaveLength(before + 1);
  await page.unroute(/\/rules(\?|$)/);
  await report(page).getByRole("button", { name: "Повторить неудачные (1)" }).click();
  await expect(report(page)).toContainText("повтор: применено 1");
  expect(await rulesOf(stand.url)).toHaveLength(before + 1);
});

test("за операцией не уследить: отказ правила говорит уведомление", async ({ page, openApp }) => {
  test.setTimeout(60_000);
  await openApp();
  await spoil(page, 1, (rule) => ({ ...rule, steps: [] }));
  // Операция на экране не заканчивается: чтения её хода обрываются
  await page.route(/\/operations(\/|\?|$)/, async (route) => {
    if (route.request().method() !== "POST") return route.abort();
    const answer = await route.fetch();
    return route.fulfill({ response: answer, json: { ...((await answer.json()) as Body), state: "running" } });
  });
  await twoStopped(page, /^Движение Детектор/);
  await expect(page.getByText(/^Правила «.+» нет\. Сервер не принял правило\. Нет ни одного действия/)).toBeVisible({
    timeout: 20_000,
  });
});
