import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// «Сбросить к умолчаниям…» и «Применить к другим…» из меню «Ещё» детектора (docs/react-decisions.md, ОД-1). Старая —
// js/det-actions.js, tests/ui-detektor-polya.js: C15, C16 и «C16, ревью»
const NEURAL = "30000027-0002-4000-8000-000000000000"; // нейросетевой трекер, сервер «Цех»
const CAM_SB = "30000155-0000-4000-8000-000000000000"; // сервер «Цех», Linux с GPU
const CAM_UP = "30000157-0000-4000-8000-000000000000";
const CAM_HG = "30000180-0000-4000-8000-000000000000"; // сервер «Ангар»: GPU нет
const PERSON = "/opt/AxxonSoft/AxxonOne/Models/person_v3.ann";

type Props = Record<string, unknown>;
interface Unit {
  uid: string;
  version: string;
  properties: Props;
}
const unitOf = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
const propsOf = async (url: string, uid: string) => (await unitOf(url, uid)).properties;
async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok, `${url}: ${res.status}`).toBe(true);
  return (await res.json()) as T;
}
/** Нейросетевой трекер на камере cam. */
async function make(url: string, cam: string, name: string, properties: Props): Promise<string> {
  const { done } = await post<{ done: { units: Unit[] }[] }>(`${url}/units`, {
    idempotencyKey: crypto.randomUUID(),
    items: [
      {
        kind: "det",
        parentId: cam,
        name,
        properties: { builtin: false, detectorKind: "other", analyticsKind: "neural", enabled: true, ...properties },
      },
    ],
  });
  return done[0]?.units[0]?.uid ?? "";
}
/** Правка другого пользователя: мимо страницы. */
async function patch(url: string, uid: string, properties: Props) {
  const { version } = await unitOf(url, uid);
  await post(`${url}/operations`, {
    idempotencyKey: crypto.randomUUID(),
    items: [{ uid, patch: { properties } }],
    expectedVersions: { [uid]: version },
    wait: true,
  });
}

// Окно старой — #bmodal без роли
const modal = (page: Page) => page.getByRole("dialog").or(page.locator("#bmodal.open"));
const recipients = (page: Page) => modal(page).locator(".cp-pick");
const picked = (page: Page, n: number) =>
  expect(modal(page)).toContainText(new RegExp(`Выбрано:\\s*${String(n)}(?!\\d)`));
async function go(page: Page, url: string, ui: "old" | "new", uid: string) {
  await page.goto("about:blank");
  await page.goto(`${url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#node=${uid}&tab=gen`);
  await expect(page.locator("main .dw-ptabs")).toBeVisible({ timeout: 15_000 });
}
async function openMenu(page: Page) {
  await page.locator("main").getByRole("button", { name: "Ещё", exact: true }).click();
}
async function choose(page: Page, item: string) {
  await openMenu(page);
  await page.getByRole("menuitem", { name: item }).click();
  await expect(modal(page)).toBeVisible();
}
/** Применить план; окно закроется. */
async function run(page: Page, label: RegExp) {
  await modal(page).getByRole("button", { name: label }).click();
  await expect(modal(page).getByRole("button", { name: label })).toBeHidden();
}
const undo = (page: Page) => page.getByRole("button", { name: "Отменить", exact: true }).last().click();
const planOf = async (page: Page) => {
  await expect(modal(page)).toContainText(/План: \d+ детектор/);
  return modal(page);
};
const rowsOf = (page: Page) => modal(page).locator(".bk-table tbody tr");

test("сброс к умолчаниям: три режима, план, зона возвращается к «Вся картинка», «Отменить»", async ({
  page,
  stand,
  ui,
}) => {
  test.setTimeout(60_000);
  await patch(stand.url, NEURAL, { classes: ["person"], showTracks: true });
  const was = await propsOf(stand.url, NEURAL);
  expect(was["zone"]).toBeTruthy();
  await go(page, stand.url, ui, NEURAL);

  await test.step("в окне — «Параметр, Сейчас, Станет» и три режима", async () => {
    await choose(page, "Сбросить к умолчаниям…");
    await expect(modal(page)).toContainText("Сбросить к умолчаниям: «");
    await expect(modal(page).getByRole("columnheader")).toHaveText(["#", "Параметр", "Сейчас", "Станет"]);
    await expect(modal(page).getByRole("group", { name: "Что сбросить" }).getByRole("button")).toHaveText([
      "Всё",
      "Только зоны и размеры на кадре",
      "Только остальные настройки",
    ]);
    await expect(modal(page)).toContainText("Поддетекторы консоль не сбрасывает: их настройки остаются.");
    await expect(recipients(page)).toHaveCount(0);
  });

  await test.step("только зоны: настройки не тронуты", async () => {
    await modal(page).getByRole("button", { name: "Только зоны и размеры на кадре" }).click();
    await expect(modal(page).getByRole("row", { name: /Классы объектов/ })).toHaveCount(0);
    await expect(modal(page).getByRole("row", { name: /Зоны/ })).toContainText("Вся картинка");
    const rows = await rowsOf(page).count();
    await modal(page).getByRole("button", { name: "Показать план" }).click();
    await planOf(page);
    await expect(rowsOf(page)).toHaveCount(rows);
    await run(page, /^Сбросить \(/);
    await expect.poll(async () => (await propsOf(stand.url, NEURAL))["zone"] ?? null).toBeNull();
    expect((await propsOf(stand.url, NEURAL))["classes"]).toEqual(["person"]);
    await undo(page);
    await expect.poll(() => propsOf(stand.url, NEURAL)).toEqual(was);
  });

  await test.step("только остальные: зона не тронута", async () => {
    await go(page, stand.url, ui, NEURAL);
    await choose(page, "Сбросить к умолчаниям…");
    await modal(page).getByRole("button", { name: "Только остальные настройки" }).click();
    await expect(modal(page).getByRole("row", { name: /Зоны/ })).toHaveCount(0);
    await expect(modal(page).getByRole("row", { name: /Классы объектов/ })).toBeVisible();
    await modal(page).getByRole("button", { name: "Показать план" }).click();
    await planOf(page);
    await run(page, /^Сбросить \(/);
    await expect.poll(async () => (await propsOf(stand.url, NEURAL))["classes"] ?? null).toBeNull();
    const now = await propsOf(stand.url, NEURAL);
    expect(now["zone"]).toEqual(was["zone"]);
    expect(now["sensitivity"]).toEqual(was["sensitivity"]);
  });
});

test("сброс: «такие же детекторы» — получатели ниже, одна операция на всех", async ({ page, stand, ui }) => {
  test.setTimeout(60_000);
  const sb = await make(stand.url, CAM_SB, "Сброс: цех", { classes: ["person", "car"], sensitivity: 70 });
  const hg = await make(stand.url, CAM_HG, "Сброс: ангар", { classes: ["person", "bike"], showTracks: false });
  const all = [NEURAL, sb, hg];
  const was = await Promise.all(all.map((u) => propsOf(stand.url, u)));
  await go(page, stand.url, ui, NEURAL);
  await choose(page, "Сбросить к умолчаниям…");
  await expect(rowsOf(page).first()).toBeVisible();
  const also = modal(page).getByRole("switch", { name: "Сбросить и такие же детекторы" });
  await expect(also).toHaveAttribute("aria-checked", "false");
  await also.click();
  await expect(recipients(page)).toHaveCount(2);
  await modal(page)
    .getByRole("checkbox", { name: /Выбрать всех \(2\)/ })
    .check();
  await picked(page, 2);
  await modal(page).getByRole("button", { name: "Показать план" }).click();
  const plan = await planOf(page);
  await expect(plan).toContainText("План: 3 детектора");
  await expect(plan.getByRole("heading", { level: 5 })).toHaveCount(3);
  await run(page, /^Сбросить \(/);
  // Сервер выполняет шаги по одному
  const classes = () => Promise.all(all.map(async (u) => (await propsOf(stand.url, u))["classes"] ?? null));
  await expect.poll(classes, { timeout: 10_000 }).toEqual([null, null, null]);
  const now = await Promise.all(all.map((u) => propsOf(stand.url, u)));
  expect(now.map((p) => p["sensitivity"])).toEqual(was.map((p) => p["sensitivity"]));
  await undo(page);
  await expect.poll(() => Promise.all(all.map((u) => propsOf(stand.url, u)))).toEqual(was);
});

test("применить к другим: отбор получателей, пропуск с причиной, «Отменить»", async ({ page, stand, ui }) => {
  test.setTimeout(60_000);
  await patch(stand.url, NEURAL, {
    neuralNet: { file: PERSON, processor: "gpu" },
    decoder: "gpu",
    sensitivity: 33,
    alarmKinds: ["motion"],
  });
  const sb = await make(stand.url, CAM_SB, "Перенос: цех", { classes: ["person"] });
  const hg = await make(stand.url, CAM_HG, "Перенос: ангар", { classes: ["person"] });
  await make(stand.url, CAM_UP, "Перенос: упаковка", { classes: ["person"] });
  const was = await Promise.all([sb, hg].map((u) => propsOf(stand.url, u)));
  await go(page, stand.url, ui, NEURAL);
  await choose(page, "Применить к другим…");
  const dialog = modal(page);

  await test.step("группы: зоны не отмечены, остальные — да", async () => {
    await expect(dialog.getByRole("checkbox", { name: "Нейросеть и процессор" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Условия и пороги" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Зоны и размеры на кадре" })).not.toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Лица и номера" })).toHaveCount(0);
    await expect(dialog).toContainText("Не копируются: имя, вид, сервер, «Включён», поддетекторы.");
    await expect(dialog).toContainText("Встроенные детекторы камеры настраивает сама камера, их в списке нет.");
  });

  await test.step("отбор по серверу, поиск не теряет выбранных, Shift — ряд", async () => {
    await dialog.getByRole("button", { name: "Далее" }).click();
    await expect(recipients(page)).toHaveCount(3);
    await dialog.getByRole("button", { name: /^Фильтр списка/ }).click();
    await dialog.getByRole("button", { name: /Цех/ }).click();
    await expect(recipients(page)).toHaveCount(2);
    await dialog.getByRole("button", { name: /^все/ }).click();
    await expect(recipients(page)).toHaveCount(3);
    await recipients(page).first().getByRole("checkbox").click();
    await picked(page, 1);
    const search = dialog.getByPlaceholder("Имя, камера, сервер…");
    await search.fill("упаковка");
    await expect(recipients(page)).toHaveCount(1);
    await picked(page, 1);
    await search.fill("");
    await expect(recipients(page)).toHaveCount(3);
    await recipients(page)
      .last()
      .getByRole("checkbox")
      .click({ modifiers: ["Shift"] });
    await picked(page, 3);
    await recipients(page).filter({ hasText: "Перенос: упаковка" }).getByRole("checkbox").click();
    await picked(page, 2);
  });

  await test.step("план: словами, пропуск у «Ангара» с причиной", async () => {
    await dialog.getByRole("button", { name: "Показать план (2)" }).click();
    const plan = await planOf(page);
    await expect(plan.getByRole("heading", { level: 5 })).toHaveCount(2);
    await expect(plan.getByRole("row", { name: /Что считать тревогой/ }).first()).not.toContainText("motion");
    const skipped = plan.getByRole("listitem").filter({ hasText: "Пропущено" });
    await expect(skipped.filter({ hasText: "нет процессора" })).toHaveCount(1);
    await expect(skipped.filter({ hasText: "нет устройства" })).toHaveCount(1);
    await run(page, /^Применить \(/);
  });

  await test.step("на сервере: «Цех» получил всё, «Ангар» — без нейросети и декодера", async () => {
    // Сервер выполняет шаги по одному
    const levels = () => Promise.all([sb, hg].map(async (u) => (await propsOf(stand.url, u))["sensitivity"]));
    await expect.poll(levels, { timeout: 10_000 }).toEqual([33, 33]);
    expect(await propsOf(stand.url, sb)).toMatchObject({
      neuralNet: { file: PERSON, processor: "gpu" },
      decoder: "gpu",
      sensitivity: 33,
      alarmKinds: ["motion"],
    });
    const far = await propsOf(stand.url, hg);
    expect(far["neuralNet"]).toBeUndefined();
    expect(far["decoder"]).not.toBe("gpu");
    await undo(page);
    await expect.poll(() => Promise.all([sb, hg].map((u) => propsOf(stand.url, u)))).toEqual(was);
  });
});

test("применить к другим: лишний ключ получателя уходит, чужую правку после плана сервер не даёт затереть", async ({
  page,
  stand,
  ui,
}) => {
  test.setTimeout(60_000);
  await patch(stand.url, NEURAL, {
    neuralNet: { file: null, processor: "cpu" },
    scanWindow: { width: 960, height: 540 },
    sensitivity: 34,
  });
  const sb = await make(stand.url, CAM_SB, "Перенос: цех", {
    neuralNet: { file: PERSON, processor: "gpu" },
    scanWindow: { width: 800, height: 600, stepWidth: 100 },
  });
  /** Отметить только эти группы и получателя. */
  const only = async (groups: RegExp) => {
    for (const box of await modal(page).locator(".cp-group").all())
      await box.getByRole("checkbox").setChecked(groups.test((await box.textContent()) ?? ""));
    await modal(page).getByRole("button", { name: "Далее" }).click();
    await recipients(page).getByRole("checkbox").check();
    await modal(page).getByRole("button", { name: "Показать план (1)" }).click();
    return planOf(page);
  };

  await test.step("объекты — как у источника", async () => {
    await go(page, stand.url, ui, NEURAL);
    await choose(page, "Применить к другим…");
    const plan = await only(/Нейросеть и процессор|Зоны и размеры/);
    await expect(plan.getByRole("row", { name: /Сканирующее окно/ }).first()).toBeVisible();
    await run(page, /^Применить \(/);
    await expect.poll(async () => (await propsOf(stand.url, sb))["scanWindow"]).toEqual({ width: 960, height: 540 });
    const now = await propsOf(stand.url, sb);
    expect((now["neuralNet"] as Props | undefined)?.["file"] ?? null).toBeNull();
    expect(now["zone"]).toEqual((await propsOf(stand.url, NEURAL))["zone"]);
  });

  await test.step("получателя изменили после плана: отказ, правка цела", async () => {
    await go(page, stand.url, ui, NEURAL);
    await choose(page, "Применить к другим…");
    await only(/Условия и пороги/);
    await patch(stand.url, sb, { sensitivity: 91 });
    await run(page, /^Применить \(/);
    await expect(page.getByText(/измен/i).last()).toBeVisible();
    expect((await propsOf(stand.url, sb))["sensitivity"]).toBe(91);
  });
});

test("неприменённая правка: оба пункта выключены и называют причину", async ({ page, stand, ui }) => {
  await go(page, stand.url, ui, NEURAL);
  await page.locator("main").getByRole("switch", { name: "Показывать треки объектов" }).click();
  await openMenu(page);
  for (const name of ["Сбросить к умолчаниям…", "Применить к другим…"]) {
    const item = page.getByRole("menuitem", { name });
    await expect(item).toBeDisabled();
    await expect(item).toContainText("У детектора есть неприменённые правки");
  }
});

test("окно открывается и со страницы «Все параметры»", async ({ page, stand, ui }) => {
  await go(page, stand.url, ui, NEURAL);
  await openMenu(page);
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await expect(page.locator("main .dw-ptabs")).toHaveCount(0);
  await choose(page, "Сбросить к умолчаниям…");
  await expect(modal(page)).toContainText("Сбросить к умолчаниям: «Нейросетевой трекер»");
});
