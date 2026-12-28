import type { Page } from "@playwright/test";
import { clickAssistant, expect, test } from "../stand.ts";

// Сервер не принял правку: окно плана остаётся, причины в нём списком, щелчок ведёт к полю (идея И-19)
test.use({ ui: "new" });

const CAMERA = "30000121-0000-4000-8000-000000000000";
const VOLUME = "60000001-0000-4000-8000-000000000000";
const TRACKER = "30000027-0001-4000-8000-000000000000";

const main = (page: Page) => page.getByRole("main");
const dialog = (page: Page) => page.getByRole("dialog");
const refusals = (page: Page) => dialog(page).getByRole("alert");
const applyButton = (page: Page) => dialog(page).getByRole("button", { name: /^Применить/ });
const openPlan = (page: Page) => page.getByRole("button", { name: /^Показать план \([1-9]/ }).click();
const propsOf = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units/${uid}`)).json()) as { properties: Record<string, unknown> }).properties;
/** Поле с правкой: к подписи добавлена отметка «изменено». */
const field = (page: Page, label: string) => main(page).getByLabel(new RegExp(`^${label}(изменено)?( с)?(изменено)?$`));
const tab = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });

/** «Все параметры» камеры: на двух вкладках числа вне пределов схемы. */
async function wrongCamera(page: Page) {
  await tab(page, "Основные").click();
  await field(page, "Адрес").fill("300");
  await tab(page, "Подключение").click();
  await field(page, "Тайм-аут").fill("99");
}

test("отказ не закрывает окно: причины по всем полям, «Применить» ждёт, снятая строка уносит свой отказ", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&form=all`);
  await wrongCamera(page);
  await openPlan(page);
  await expect(refusals(page)).toContainText("Сервер не принял правки. Исправить значения или убрать строки из плана.");
  await expect(refusals(page).getByRole("listitem")).toHaveText([/Адрес: не больше 255/, /Тайм-аут: не больше 60/]);
  await expect(applyButton(page)).toBeDisabled();
  // Уведомление жило две секунды; окно стоит, пока человек его не закроет
  await page.waitForTimeout(3_000);
  await expect(refusals(page)).toBeVisible();
  await dialog(page)
    .getByRole("button", { name: /^Убрать из плана: .*Адрес$/ })
    .click();
  await expect(refusals(page).getByRole("listitem")).toHaveText([/Тайм-аут: не больше 60/]);
  await expect(refusals(page)).toContainText("Сервер не принял правку. Исправить значение или убрать строку из плана.");
  await expect(applyButton(page)).toBeDisabled();
  expect((await propsOf(stand.url, CAMERA))["timeout"]).not.toBe(99);
});

test("щелчок по отказу открывает вкладку, где правили, и ставит фокус в поле; исправленное применяется", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&form=all`);
  await wrongCamera(page);
  await openPlan(page);
  await refusals(page).getByRole("button", { name: /Адрес/ }).click();
  await expect(dialog(page)).toHaveCount(0);
  const address = field(page, "Адрес");
  await expect(address).toBeFocused();
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await address.fill("12");
  // Второй отказ — на соседней вкладке
  await openPlan(page);
  await refusals(page)
    .getByRole("button", { name: /Тайм-аут/ })
    .click();
  const timeout = field(page, "Тайм-аут");
  await expect(timeout).toBeFocused();
  await timeout.fill("30");
  await openPlan(page);
  await expect(applyButton(page)).toBeEnabled();
  await expect(refusals(page)).toHaveCount(0);
  await applyButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => propsOf(stand.url, CAMERA)).toMatchObject({ ptzAddress: 12, timeout: 30 });
});

test("план всех правок называет объект, щелчок открывает его карточку", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await main(page).getByRole("switch", { name: "Отсеивать лишние объекты нейросетью" }).click();
  // Ссылка в адресе открытой консоли: другой объект, черновик остаётся
  await page.evaluate(`location.hash = "node=${CAMERA}&form=all"`);
  await expect(tab(page, "Основные")).toBeVisible();
  await page.getByRole("button", { name: "Показать все правки" }).click();
  await refusals(page).getByRole("button", { name: "«Трекер объектов»: Файл нейрофильтра: обязательно" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(main(page).getByLabel("Файл нейрофильтра")).toBeFocused();
});

test("своя вкладка карточки поля больше не показывает — оно в «Все параметры»", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&form=all`);
  await tab(page, "Подключение").click();
  await field(page, "Тайм-аут повторного подключения").fill("999");
  // Правка сделана в форме, а открыта настройка
  await main(page).getByRole("button", { name: "Вернуться к настройке" }).click();
  await openPlan(page);
  await refusals(page)
    .getByRole("button", { name: /повторного/ })
    .click();
  await expect(field(page, "Тайм-аут повторного подключения")).toBeFocused();
});

test("сервер отклонил саму запись: окно остаётся с причиной, отправить можно снова", async ({ page, openApp }) => {
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { capabilities: { operations: string[] } };
    const off = ["validateUnits", "createOperation"];
    body.capabilities.operations = body.capabilities.operations.filter((op) => !off.includes(op));
    await route.fulfill({ response: res, json: body });
  });
  await openApp(`#node=${CAMERA}&form=all`);
  await tab(page, "Подключение").click();
  await field(page, "Тайм-аут").fill("99");
  await openPlan(page);
  await applyButton(page).click();
  await expect(refusals(page).getByRole("listitem")).toHaveText([/Тайм-аут: не больше 60/]);
  await expect(applyButton(page)).toBeEnabled();
  // Поля сервер не назвал: причина без ссылки
  await page.route(`**/units/${CAMERA}`, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 500,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "INTERNAL", message: "" }),
        })
      : route.fallback(),
  );
  await applyButton(page).click();
  await expect(refusals(page)).toContainText("Сервер не применил правку. Она осталась в плане.");
  await expect(refusals(page).getByRole("listitem")).toHaveText([/^«Ворота №1»: /]);
  await expect(refusals(page).getByRole("button")).toHaveCount(0);
  await expect(page.locator("#tst .toast-i")).toHaveCount(0);
});

/** Сервер проверил план, а саму запись отклонил: поле timeout не принято. */
async function refuseWrite(page: Page, answer: () => Promise<void> = () => Promise.resolve()) {
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { capabilities: { operations: string[] } };
    body.capabilities.operations = body.capabilities.operations.filter((op) => op !== "createOperation");
    await route.fulfill({ response: res, json: body });
  });
  await page.route(`**/units/${CAMERA}`, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await answer();
    return route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      body: JSON.stringify({
        code: "VALIDATION_FAILED",
        message: "",
        errors: [
          { field: "/properties/timeout", code: "VALIDATION_FAILED", params: { keyword: "maximum", limit: 20 } },
        ],
      }),
    });
  });
}

test("проверка пропустила, запись отклонена: щелчок ведёт к полю, и оно отмечено", async ({ page, openApp }) => {
  await refuseWrite(page);
  await openApp(`#node=${CAMERA}&form=all`);
  await tab(page, "Подключение").click();
  await field(page, "Тайм-аут").fill("40");
  await openPlan(page);
  await applyButton(page).click();
  await refusals(page)
    .getByRole("button", { name: /Тайм-аут/ })
    .click();
  await expect(field(page, "Тайм-аут")).toBeFocused();
  await expect(field(page, "Тайм-аут")).toHaveAttribute("aria-invalid", "true");
});

// И-95: отказ в три строки исчезал через 2 секунды, как «Скопировано»
test("окно закрыли, пока шла запись: отказ называет уведомление и держится, пока его читают", async ({
  page,
  openApp,
}) => {
  await page.clock.install();
  let answer = () => {};
  const wait = new Promise<void>((done) => (answer = done));
  await refuseWrite(page, () => wait);
  await openApp(`#node=${CAMERA}&form=all`);
  await tab(page, "Подключение").click();
  await field(page, "Тайм-аут").fill("40");
  await openPlan(page);
  await applyButton(page).click();
  await dialog(page).getByRole("button", { name: "Назад" }).click();
  await expect(dialog(page)).toHaveCount(0);
  answer();
  const said = page.locator("#tst .toast-i");
  await expect(said).toContainText("Ворота №1");
  await page.clock.runFor(3000);
  await expect(said).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(said).toHaveCount(0);
});

test("план открыт из другого раздела: щелчок ведёт на вкладку карточки, где правили", async ({ page, openApp }) => {
  // На узком экране панель ассистента прячется сама
  await page.setViewportSize({ width: 1800, height: 900 });
  await openApp();
  // План всех правок вне карточки открывает только ассистент: сначала его правка
  const assistant = page.getByRole("complementary", { name: "Ассистент" });
  await clickAssistant(page);
  await assistant.getByRole("textbox").fill("выключи запись на камере Переговорная");
  await assistant.getByRole("textbox").press("Enter");
  await expect(assistant.getByRole("button", { name: "Показать план" })).toBeVisible();
  await page.evaluate(`location.hash = "node=${VOLUME}"`);
  const disk = main(page).getByLabel("Диск", { exact: true });
  await disk.selectOption({ label: "C: · 256 ГБ · системный · свободно 128 ГБ" });
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  // Щелчок мимо спрятал панель
  await clickAssistant(page);
  await assistant.getByRole("button", { name: "Показать план" }).click();
  await refusals(page)
    .getByRole("button", { name: /мало свободного места/ })
    .click();
  // Размер не меняли, но мешает он: фокус — в поле карточки, а не в «Все параметры»
  await expect(main(page).getByLabel("Размер", { exact: true })).toBeFocused();
  await expect(main(page).getByRole("button", { name: "Вернуться к настройке" })).toHaveCount(0);
});
