import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Правка Максима 2026-12-14 (b255486b): черновик камеры — поля вложенных объектов, которые консоль дочитала с сервера
// после начала правки, не попадают в план; правка вложенного объекта не теряется, когда другой пользователь сменил его.
// Старая — tests/ui-chernovik-kamery-detektory.js. В React черновик — список правок по объекту (src/core/draft): чтение
// записей правкой не становится, ошибки не было — сценарий держит это на обоих (docs/react-decisions.md, «Перенос правок
// Максима — 2026-12-14, камера»)
const CAM = "30000038-0000-4000-8000-000000000000"; // «Парковка»: детекторы, в четырёх папках
const SMOKE = "30000038-0085-4000-8000-000000000001"; // её «Дым и огонь»
const FIGHT = "30000013-0081-4000-8000-000000000002"; // «Драка» камеры «Главный вход»
const ARCH = "50000001-0000-4000-8000-000000000000"; // «Хранилище — Офис»
const HALL = "30000048-0000-4000-8000-000000000000"; // «Коридор 1» этого хранилища: потоки, датчики
const HALL_MAIN = "30000048-0001-4000-8000-000000000000"; // его поток «Основной»

/** Правка другого пользователя: сервер шлёт её в поток. */
async function patch(url: string, uid: string, properties: object) {
  const { version } = (await (await fetch(`${url}/units/${uid}`)).json()) as { version: string };
  const res = await fetch(`${url}/units/${uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
    body: JSON.stringify({ properties }),
  });
  expect(res.ok).toBe(true);
}
/** Событие устройства извне: неисправность, переезд. */
async function event(url: string, body: object) {
  const res = await fetch(`${url}/test/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok).toBe(true);
}
const open = (page: Page, url: string, ui: "old" | "new", hash: string) =>
  page.goto(`${url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#${hash}`);
// Окно плана старой — #bmodal без роли
const modal = (page: Page) => page.getByRole("dialog").or(page.locator("#bmodal.open"));
/** Поток донёс правки другого пользователя: консоль дочитала записи */
const settle = (page: Page) => page.waitForTimeout(1500);

test("черновик камеры: записи детекторов, которые консоль дочитала после начала правки, не попадают в план", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui, `node=${CAM}&tab=gen`);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Убрать" }).first().click();
  const plan = page.getByRole("button", { name: "Показать план (1)" });
  await expect(plan).toBeVisible();

  // Вкладка «Детекторы» читает детекторы камеры уже после начала правки
  await main.getByRole("button", { name: "Детекторы", exact: true }).click();
  await expect(main.getByText(/^Дым и огонь/).first()).toBeVisible();
  // Другой пользователь: правка детектора, неисправность, переезд детектора с другой камеры сюда
  await patch(stand.url, SMOKE, { confirmFrames: 7 });
  await event(stand.url, { type: "device.fault", deviceId: SMOKE, fault: "conn" });
  await event(stand.url, { type: "device.parent", deviceId: FIGHT, parentId: CAM });
  await settle(page);

  await expect(plan).toBeVisible();
  await plan.click();
  const dialog = modal(page);
  await expect(dialog.getByText("План: «Парковка», 1 изменение")).toBeVisible();
  await expect(dialog.getByRole("row", { name: /^1 Папки/ })).toBeVisible();
  for (const text of ["Добавить", "Драка", "Дым и огонь", "Измерений"]) await expect(dialog).not.toContainText(text);
});

test("черновик: правка вложенного детектора остаётся, когда другой пользователь его изменил", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui, `node=${CAM}&tab=gen`);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Убрать" }).first().click();
  await main.getByRole("button", { name: "Детекторы", exact: true }).click();
  await main
    .getByText(/^Дым и огонь/)
    .first()
    .click();
  // Поле «Имя» блока «Параметры»: у старой подпись — текст перед полем
  const name = page
    .getByText(/^Имя\s*(изменено)?$/)
    .first()
    .locator("xpath=following::input[1]");
  await name.fill("Дым и огонь — моё");
  await name.press("Tab");
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();

  await patch(stand.url, SMOKE, { confirmFrames: 7 });
  await settle(page);
  await expect(name).toHaveValue("Дым и огонь — моё");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(modal(page).getByRole("row", { name: /Имя Дым и огонь Дым и огонь — моё/ })).toBeVisible();
});

test("хранилище: режим записи камеры остаётся, её потоки — не строки плана", async ({ page, stand, ui }) => {
  await open(page, stand.url, ui, `node=${ARCH}`);
  const main = page.locator("main");
  await main
    .getByRole("combobox", { name: "Режим записи в «Хранилище — Офис»: Коридор 1" })
    .selectOption({ label: "Всегда" });
  await expect(page.getByRole("button", { name: /^Показать план/ })).toBeVisible();

  // Другой пользователь сменил поток камеры и саму камеру
  await patch(stand.url, HALL_MAIN, { fps: 15 });
  await patch(stand.url, HALL, { preRecordSec: 9 });
  await settle(page);

  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = modal(page);
  await expect(dialog.getByRole("row", { name: /«Коридор 1»: Режим записи .* Всегда/ })).toBeVisible();
  // Датчики камеры старая после такой правки показывает строками «Добавить» — её ошибка, docs/react-plan.md, раздел 10;
  // у React их нет: e2e/react/camera-draft-kids.spec.ts
  for (const text of ["к/с", "Поток", "Предзапись"]) await expect(dialog).not.toContainText(text);
});
