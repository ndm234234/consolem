import type { Locator, Page } from "@playwright/test";
import { expect, skipCountdown, test } from "../stand.ts";

// Правило детектора на вкладке «Автоматизация» детектора (прототип 153, пункт D9): сверху один список «Правила» с метками
// и «Новое правило ▾», ниже блок «Правило детектора» — итог, «Изменить», поля; правка — черновиком карточки, план,
// запрос к /rules. Правило детектора — правило с одним событием, в нём match.detector. Удаление детектора удаляет и его
// правило; мастер «Добавить детекторы» на одной камере создаёт правило нового детектора
const DET = "30000016-0000-4000-8000-000000000000"; // «Детектор движения» на камере «Главный вход»
const CAM = "30000013-0000-4000-8000-000000000000";
const GATE = "30000121-0000-4000-8000-000000000000";

interface Rule {
  id: string;
  name: string;
  version: string;
  triggers: { match: Record<string, unknown>; target: { include: { uid: string }[] } | null }[];
  conditions: { kind: string }[];
  steps: { action?: string }[];
}
const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
const rulesOf = async (url: string, det: string) =>
  (await read<{ items: Rule[] }>(`${url}/rules`)).items.filter(
    (r) => r.triggers.length === 1 && r.triggers[0]?.match["detector"] === det,
  );

const main = (page: Page) => page.locator("main");
const block = (page: Page) => main(page).locator(".drl");
const list = (page: Page) => main(page).locator(".drl-list");
async function openTab(page: Page) {
  await main(page)
    .getByRole("tab", { name: /^Автоматизация/ })
    .click();
  await expect(block(page)).toBeVisible({ timeout: 15_000 });
}
const check = (scope: Locator, label: string) => scope.getByRole("checkbox", { name: label });
async function apply(page: Page): Promise<string> {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const table = page.locator("table.bk-table").last();
  const text = (await table.textContent()) ?? "";
  await page.getByRole("button", { name: /^Применить \(/ }).click();
  await expect(table).toBeHidden();
  return text;
}

test("вкладка: список «Правила» с метками, правила камеры свёрнуты, «Новое правило» — два пункта", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${DET}`);
  await openTab(page);
  await expect(list(page).getByRole("heading")).toHaveText("Правила (2)");
  const kind = list(page).locator("li", { hasText: "Охрана входа ночью" });
  await expect(kind).toContainText("любой детектор движения");
  await expect(list(page)).not.toContainText("камера «Главный вход»");
  await list(page)
    .getByRole("button", { name: /^Ещё 3 правила камеры/ })
    .click();
  await expect(list(page).getByText("камера «Главный вход»")).toHaveCount(3);
  await list(page).getByRole("button", { name: "Скрыть правила камеры" }).click();
  await expect(list(page).getByText("камера «Главный вход»")).toHaveCount(0);
  // Кнопок «Создать правило» и «Добавить камеру к правилу…» на вкладке нет: они в меню «Новое правило»
  await expect(main(page).getByRole("button", { name: "Создать правило", exact: true })).toHaveCount(0);
  await list(page).getByRole("button", { name: "Новое правило" }).click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveText(/^Создать правило детектора в «Автоматизации»/);
  await expect(items.nth(1)).toHaveText(/^Добавить камеру к правилу, которое уже есть/);
  // Без своего правила: итог о других правилах, одна кнопка и ссылка; поля свёрнуты
  await page.keyboard.press("Escape");
  await expect(block(page)).toContainText(
    "У детектора нет своего правила. Его события обрабатывают правила из списка выше.",
  );
  await expect(block(page).getByRole("switch")).toHaveCount(0);
  await expect(check(block(page), "Записывать видео")).toBeHidden();
  await block(page).getByRole("button", { name: "Другие действия…" }).click();
  await expect(check(block(page), "Записывать видео")).toBeVisible();
  await expect(page.getByText(/^Не применено/)).toHaveCount(0);
});

test("блок: создать, изменить и удалить правило детектора через план", async ({ page, openApp, stand }) => {
  test.setTimeout(90_000);
  await openApp(`#node=${DET}`);
  await openTab(page);
  // 1) Создать: «Записывать видео при срабатывании» и «на охране»
  await block(page).getByRole("button", { name: "Записывать видео при срабатывании" }).click();
  await expect(check(block(page), "Записывать видео")).toBeChecked();
  await check(block(page), "Только когда камера «Главный вход» на охране").check();
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 1 изменение");
  let plan = await apply(page);
  expect(plan).toContain("Создать правило «Детектор движения (Главный вход) → запись»");
  await expect.poll(async () => (await rulesOf(stand.url, DET)).length, { timeout: 15_000 }).toBe(1);
  const [made] = await rulesOf(stand.url, DET);
  expect(made?.triggers[0]?.target?.include[0]?.uid).toBe(CAM);
  expect(made?.conditions.map((c) => c.kind)).toEqual(["armed"]);
  expect(made?.steps.map((s) => s.action)).toEqual(["record"]);
  await expect(block(page)).toContainText("Сервер запишет видео с камеры «Главный вход», пока идёт движение.");
  await expect(block(page).getByRole("switch", { name: "Работает" })).toBeChecked();

  // 2) Снять «на охране» — тот же id, условия нет
  await check(block(page), "Только когда камера «Главный вход» на охране").uncheck();
  plan = await apply(page);
  expect(plan).toContain(`Изменить правило «${made?.name ?? ""}»: охрана`);
  await expect.poll(async () => (await rulesOf(stand.url, DET))[0]?.conditions.length, { timeout: 15_000 }).toBe(0);
  expect((await rulesOf(stand.url, DET))[0]?.id).toBe(made?.id);

  // 3) Снять запись — итог: консоль удалит правило; план удаляет его
  await check(block(page), "Записывать видео").uncheck();
  await expect(block(page)).toContainText("Консоль удалит правило детектора: в нём не останется действий.");
  plan = await apply(page);
  expect(plan).toContain(`Удалить правило «${made?.name ?? ""}»: нет действий`);
  await expect
    .poll(async () => (await fetch(`${stand.url}/rules/${made?.id ?? ""}`)).status, { timeout: 15_000 })
    .toBe(404);
  await expect(block(page)).toContainText("У детектора нет своего правила.");
});

test("удаление детектора удаляет его правило", async ({ page, openApp, stand }) => {
  test.setTimeout(90_000);
  await page.clock.install();
  await openApp(`#node=${DET}`);
  await openTab(page);
  await block(page).getByRole("button", { name: "Записывать видео при срабатывании" }).click();
  await apply(page);
  await expect.poll(async () => (await rulesOf(stand.url, DET)).length, { timeout: 15_000 }).toBe(1);
  const [made] = await rulesOf(stand.url, DET);
  await main(page).getByRole("button", { name: "Удалить…" }).first().click();
  // Окно подтверждения старой — без роли dialog
  const ask = page.locator(".cbox, [role=dialog]").filter({ hasText: "Удалить детектор?" });
  await expect(ask).toContainText(`Правило детектора «${made?.name ?? ""}» удалится вместе с ним.`);
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Удалить" }).click();
  await skipCountdown(page);
  await expect.poll(async () => (await fetch(`${stand.url}/units/${DET}`)).status).toBe(404);
  await expect
    .poll(async () => (await fetch(`${stand.url}/rules/${made?.id ?? ""}`)).status, { timeout: 15_000 })
    .toBe(404);
});

const box = (page: Page) => page.locator(".dc-box");
const step = (page: Page) => box(page).locator(".dc-st.on");
async function next(page: Page) {
  const was = (await step(page).textContent()) ?? "";
  await expect(async () => {
    if ((await step(page).textContent()) === was)
      await box(page).getByRole("button", { name: "Далее" }).click({ timeout: 1000 });
    await expect(step(page)).not.toHaveText(was, { timeout: 1000 });
  }).toPass();
}

test("мастер: один детектор на одной камере с записью — правило нового детектора", async ({ page, openApp, stand }) => {
  test.setTimeout(90_000);
  await openApp(`#node=${GATE}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  const row = box(page).locator(".cp-det", { hasText: /^ДвижениеДетектор сработает, когда в зоне что-то движется/ });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole("radio").check();
  const before = new Set((await read<{ items: Rule[] }>(`${stand.url}/rules`)).items.map((r) => r.id));
  // «Записывать видео» — действие по виду детектора, выбрано само: «Настройка», затем «Правило»
  await next(page);
  await next(page);
  await expect(box(page)).toContainText(
    "Консоль создаст правило этого детектора. Правило будет видно в карточке детектора, на вкладке «Автоматизация».",
  );
  await next(page);
  await box(page)
    .getByRole("button", { name: /^Создать 1 детектор/ })
    .click();
  await expect(box(page)).toBeHidden();
  const fresh = async () =>
    (await read<{ items: Rule[] }>(`${stand.url}/rules`)).items.filter((r) => !before.has(r.id));
  await expect.poll(async () => (await fresh()).length, { timeout: 20_000 }).toBe(1);
  const [rule] = await fresh();
  const det = (rule?.triggers[0]?.match["detector"] as string | undefined) ?? "";
  expect(rule?.triggers).toHaveLength(1);
  expect(det).not.toBe("");
  expect((await read<{ parentId: string }>(`${stand.url}/units/${det}`)).parentId).toBe(GATE);
});
