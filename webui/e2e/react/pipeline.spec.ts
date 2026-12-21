import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Форма настроек составного детектора (rulePipeline), из прототипа 164
test.use({ ui: "new" });
const CAMERA = "30000041-0000-4000-8000-000000000000";
const PIPELINE = {
  prompts: ["person"],
  attribute: { prompt: "helmet", present: false, threshold: 60 },
  dwellSec: 10,
  verify: { enabled: true, question: "Человек на кадре без каски?" },
};

interface Unit {
  uid: string;
  name: string;
  properties: Record<string, unknown>;
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const unit = (url: string, uid: string) => read<Unit>(`${url}/units/${uid}`);
/** Составной детектор на камере, открытый в окне. После openApp: оно сбрасывает стенд. */
async function seed(page: Page, url: string, pipeline?: object): Promise<string> {
  const name = "Каски у крана";
  const res = await fetch(`${url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      items: [
        {
          kind: "det",
          parentId: CAMERA,
          name,
          properties: {
            detectorKind: "other",
            analyticsKind: "rulePipeline",
            enabled: true,
            ...(pipeline && { pipeline }),
          },
        },
      ],
    }),
  });
  expect(res.ok, await res.clone().text()).toBe(true);
  let uid = "";
  await expect
    .poll(async () => {
      const { items } = await read<{ items: Unit[] }>(`${url}/units?parentId=${CAMERA}`);
      uid = items.find((u) => u.name === name)?.uid ?? "";
      return uid;
    })
    .not.toBe("");
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${uid}`);
  return uid;
}
const field = (page: Page, name: string) => page.locator(`[data-field="${name}"]`);
const input = (page: Page, name: string) => field(page, name).locator("input, textarea").first();
const when = (page: Page) => page.locator(".dw-sec", { hasText: "Когда сработает детектор" });
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page.getByRole("button", { name: /^Применить \(/ }).click();
}

test("окно: условия словами, несколько целей, запись на сервер", async ({ page, openApp, stand }) => {
  await openApp();
  const uid = await seed(page, stand.url, PIPELINE);
  await expect(when(page)).toContainText("У цели не должно быть признака «helmet»");
  await page.getByRole("button", { name: "Добавить цель" }).click();
  await field(page, "prompts").locator("input").nth(1).fill("погрузчик");
  await expect(field(page, "prompts")).toContainText("Модель понимает только английский текст");
  await field(page, "prompts").locator("input").nth(1).fill("forklift");
  await expect(field(page, "prompts")).not.toContainText("Модель понимает только английский текст");
  await expect(when(page)).toContainText("«person», «forklift»");
  // Признак один на все цели: «погрузчик без каски» — тоже сработка
  await expect(when(page)).toContainText("У каждой из этих целей не должно быть признака «helmet»");
  await input(page, "dwellSec").fill("20");
  await input(page, "dwellSec").blur();
  await apply(page);
  await expect
    .poll(async () => (await unit(stand.url, uid)).properties["pipeline"])
    .toEqual({ ...PIPELINE, prompts: ["person", "forklift"], dwellSec: 20 });
});

test("окно без условий: ничего не ищет и не работает; после цели ограничений нет", async ({ page, openApp, stand }) => {
  await openApp();
  const uid = await seed(page, stand.url);
  await expect(when(page)).toContainText("Детектор ничего не ищет");
  await expect(page.locator(".dw-head")).toContainText("Детектор не работает");
  await expect(page.getByText("не задано, что искать")).toHaveCount(1);
  await input(page, "prompts").fill("person");
  await apply(page);
  await expect.poll(async () => (await unit(stand.url, uid)).properties["pipeline"]).toEqual({ prompts: ["person"] });
  await expect(page.locator(".dw-head")).toContainText("Детектор работает");
});

test("окно: пустой признак и пустой вопрос не дают применить", async ({ page, openApp, stand }) => {
  await openApp();
  await seed(page, stand.url, { prompts: ["person"] });
  await page.getByRole("switch", { name: "Проверять признак цели" }).click();
  await expect(field(page, "attribute.prompt").getByRole("alert")).toContainText("Ввести признак");
  await input(page, "attribute.prompt").fill("helmet");
  await page.getByRole("switch", { name: "Проверять сработки через VLM" }).click();
  await expect(field(page, "verify.question").getByRole("alert")).toContainText("Ввести вопрос");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog", { name: /^План/ });
  await expect(plan.getByRole("button", { name: /^Применить \(/ })).toBeDisabled();
  await plan
    .getByRole("alert")
    .getByRole("button", { name: /Ввести вопрос/ })
    .click();
  await expect(input(page, "verify.question")).toBeFocused();
});

test("окно: отказ сервера стоит у поля и пропадает после правки", async ({ page, openApp, stand }) => {
  await openApp();
  const uid = await seed(page, stand.url, PIPELINE);
  await input(page, "verify.lowScore").fill("90");
  await input(page, "verify.lowScore").blur();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page.getByRole("dialog", { name: /^План/ }).getByRole("alert").getByRole("button").click();
  await expect(input(page, "verify.lowScore")).toBeFocused();
  await expect(field(page, "verify.lowScore").getByRole("alert")).toContainText("Нижняя граница больше верхней");
  await expect(page.getByText("VALIDATION_FAILED")).toHaveCount(0);
  await input(page, "verify.lowScore").fill("50");
  await input(page, "verify.lowScore").blur();
  await expect(field(page, "verify.lowScore").getByRole("alert")).toHaveCount(0);
  await apply(page);
  await expect
    .poll(async () => (await unit(stand.url, uid)).properties["pipeline"])
    .toMatchObject({ verify: { lowScore: 50 } });
});

test("архив: проверка берёт неприменённые условия", async ({ page, openApp, stand }) => {
  await openApp();
  const uid = await seed(page, stand.url, PIPELINE);
  await input(page, "dwellSec").fill("20");
  await input(page, "dwellSec").blur();
  await input(page, "verify.lowScore").fill("50");
  await input(page, "verify.lowScore").blur();
  const row = page.getByRole("region", { name: "Проверка на архиве" });
  await expect(row).toContainText("войдут 2 неприменённых изменения");
  await row.getByRole("button", { name: "Проверить на архиве" }).click();
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/archive-scans"));
  await page.getByRole("button", { name: "Начать проверку" }).click();
  expect(JSON.stringify((await sent).postDataJSON())).toContain('"dwellSec":');
  await expect(page.locator(".ck-diff")).toContainText("Время в зоне: 10 с → 20 с");
  const { items } = await read<{ items: { detector: { settings: { pipeline: object } } }[] }>(
    `${stand.url}/archive-passes?detectorUid=${uid}`,
  );
  expect(items.map((p) => p.detector.settings.pipeline)).toContainEqual({
    ...PIPELINE,
    dwellSec: 20,
    verify: { ...PIPELINE.verify, lowScore: 50 },
  });
  expect((await unit(stand.url, uid)).properties["pipeline"]).toEqual(PIPELINE);
});

test("мастер: условия задают при создании, отказ сервера не пускает дальше", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  const kind = page.locator(".cp-det").filter({ has: page.getByText(/^Составной детектор/) });
  await expect(kind).not.toContainText("не поднимает событий");
  await kind.getByRole("radio").check();
  const next = () => page.getByRole("button", { name: "Далее" }).click();
  await next();
  await input(page, "prompts").fill("person");
  await page.getByRole("switch", { name: "Проверять сработки через VLM" }).click();
  await next();
  await expect(input(page, "prompts")).toBeVisible();
  await input(page, "verify.question").fill("Человек на кадре без каски?");
  await input(page, "verify.lowScore").fill("90");
  await input(page, "verify.lowScore").blur();
  await next();
  await expect(field(page, "verify.lowScore").getByRole("alert")).toContainText("Нижняя граница больше верхней");
  await input(page, "verify.lowScore").fill("40");
  await input(page, "verify.lowScore").blur();
  await next();
  await expect(page.getByRole("radio", { name: /Записывать видео/ })).toBeVisible();
  await next();
  await expect(page.getByText("Что искать: «person»")).toBeVisible();
  await page.getByRole("button", { name: /^Создать 1 детектор/ }).click();
  await expect
    .poll(async () => {
      const { items } = await read<{ items: Unit[] }>(`${stand.url}/units?parentId=${CAMERA}`);
      return items.find((u) => u.properties["analyticsKind"] === "rulePipeline")?.properties["pipeline"];
    })
    .toMatchObject({ prompts: ["person"], verify: { enabled: true, question: "Человек на кадре без каски?" } });
  // Правило слушает этот детектор: вкладка «Автоматизация» его показывает
  const { items } = await read<{ items: Unit[] }>(`${stand.url}/units?parentId=${CAMERA}`);
  const uid = items.find((u) => u.properties["analyticsKind"] === "rulePipeline")?.uid ?? "";
  await expect(page.getByText("Правило создано")).toBeVisible();
  await page.goto(`${page.url().split("#")[0] ?? ""}#node=${uid}`);
  await page
    .locator(".dw-ptabs")
    .getByRole("tab", { name: /^Автоматизация/ })
    .click();
  await expect(page.locator(".dw-rules")).toContainText("Записывать видео");
  await expect(page.getByText("не поднимает событий")).toHaveCount(0);
});

test("мастер: выключенная проверка не держит плохие границы, правка снимает отказ", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await page
    .locator(".cp-det")
    .filter({ has: page.getByText(/^Составной детектор/) })
    .getByRole("radio")
    .check();
  const next = () => page.getByRole("button", { name: "Далее" }).click();
  const check = page.getByRole("switch", { name: "Проверять сработки через VLM" });
  await next();
  await input(page, "prompts").fill("person");
  await check.click();
  await input(page, "verify.question").fill("Человек на кадре без каски?");
  // Порог поиска выше верхней границы: на VLM не уйдёт ничего
  await input(page, "verify.highScore").fill("50");
  await input(page, "verify.highScore").blur();
  await expect(when(page)).toContainText("Модель VLM не проверит ни одной сработки");
  await input(page, "verify.lowScore").fill("90");
  await input(page, "verify.lowScore").blur();
  await next();
  await expect(field(page, "verify.lowScore").getByRole("alert")).toBeVisible();
  await input(page, "verify.question").fill("Без каски?");
  await expect(field(page, "verify.lowScore").getByRole("alert")).toHaveCount(0);
  await check.click();
  await next();
  await expect(page.getByRole("radio", { name: /Записывать видео/ })).toBeVisible();
});

test("окно: правка из «Все параметры» остаётся, движок в плане назван подписью", async ({ page, openApp, stand }) => {
  await openApp();
  const uid = await seed(page, stand.url, PIPELINE);
  await expect(when(page)).toContainText("с оценкой от 60 до 70 %");
  await page.getByRole("button", { name: "Все параметры" }).click();
  await page.getByLabel("Время в зоне").first().fill("20");
  await page.getByLabel("Время в зоне").first().blur();
  await page.getByRole("button", { name: "Вернуться к настройке" }).click();
  await expect(input(page, "dwellSec")).toHaveValue("20");
  await input(page, "cooldownSec").fill("90");
  await input(page, "cooldownSec").blur();
  await expect(page.getByRole("region", { name: "Проверка на архиве" })).toContainText("войдут 2 неприменённых");
  await page.getByLabel("Движок поиска").selectOption({ label: "Нейросетевой трекер" });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Нейросетевой трекер");
  await page.getByRole("button", { name: /^Применить \(/ }).click();
  await expect
    .poll(async () => (await unit(stand.url, uid)).properties["pipeline"])
    .toEqual({ ...PIPELINE, dwellSec: 20, cooldownSec: 90, detectBackend: "tracker" });
});

test("окно: без цели не применить и с вкладки «Автоматизация»", async ({ page, openApp, stand }) => {
  await openApp();
  await seed(page, stand.url, { prompts: ["person"] });
  await input(page, "prompts").fill("");
  await page
    .locator(".dw-ptabs")
    .getByRole("tab", { name: /^Автоматизация/ })
    .click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("Ввести хотя бы одну цель");
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeDisabled();
});
