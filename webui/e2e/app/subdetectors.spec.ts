import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Поддетекторы (старая консоль 348b9c07, прототип 154): «Множество объектов» с диапазоном, паузой, кадрами подряд и
// несколькими областями; свои исключения у всех видов, кроме маски; «Пересечение полосы»; «Показывать линию»;
// направление перехода между областями; предел трекера trackedObjectsMax
const POSE = "30000013-0080-4000-8000-000000000002";
const MULTI = "30000013-0090-4000-8000-000000000002";
const TRACKER = "30000027-0001-4000-8000-000000000000";

const panel = (page: Page) => page.locator("#dwRight");
async function openSub(page: Page, openApp: (hash: string) => Promise<void>, name: string) {
  await openApp(`#node=${POSE}`);
  await page.getByRole("tab", { name: /Поддетекторы/ }).click();
  await panel(page).getByText(name, { exact: true }).first().click();
}
const saved = async (page: Page, uid: string) => {
  const res = await page.request.get(`${new URL(page.url()).origin}/units/${uid}`);
  return ((await res.json()) as { properties: Record<string, unknown> }).properties;
};

test("«Множество объектов»: области, диапазон, пауза и кадры подряд", async ({ page, openApp }) => {
  await openSub(page, openApp, "Люди у кассы");
  const p = panel(page);
  await expect(p.getByText("Область 1", { exact: true })).toBeVisible();
  await expect(p.getByText("Область 2", { exact: true })).toBeVisible();
  await expect(p.getByText("Исключение 1", { exact: true })).toBeVisible();
  await expect(p.getByText("поддетектор считает объекты · 4 точки").first()).toBeVisible();
  await expect(p.getByRole("button", { name: "Область", exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "Исключение", exact: true })).toBeVisible();
  await expect(
    p.getByText(
      "Поддетектор считает объекты во всех областях вместе. Исключения детектора тоже действуют на этот поддетектор.",
    ),
  ).toBeVisible();
  await expect(p.getByRole("button", { name: "Вне диапазона" })).toHaveAttribute("aria-pressed", "true");
  await expect(
    p.getByText("Поддетектор сработает, когда число объектов в областях будет вне диапазона."),
  ).toBeVisible();
  await expect(p.getByLabel("Объектов от")).toHaveValue("2");
  await expect(p.getByLabel("Объектов до")).toHaveValue("6");
  await expect(p.getByText("Пауза между событиями", { exact: true })).toBeVisible();
  await expect(p.getByText("Кадров подряд", { exact: true })).toBeVisible();

  await test.step("начало больше конца — ошибка под полем, «Применить» правку не отправляет", async () => {
    await p.getByLabel("Объектов от").fill("8");
    await expect(p.getByText("Начало диапазона больше конца.")).toBeVisible();
    await page.getByRole("button", { name: /^Показать план/ }).click();
    // Старая отвечает на «Применить» сообщением; в новой план не откроется (отказ проверки) или «Применить» выключена
    await page.waitForTimeout(1500);
    const apply = page.getByRole("button", { name: /^Применить/ }).last();
    if ((await apply.count()) && (await apply.isEnabled())) await apply.click();
    await page.waitForTimeout(1000);
    expect((await saved(page, MULTI))["minObjects"]).toBe(2);
    if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Старая после отказа показывает вкладку детектора
    if (!(await p.getByLabel("Объектов от").isVisible())) {
      await page.getByRole("tab", { name: /Поддетекторы/ }).click();
      if (!(await p.getByLabel("Объектов от").isVisible()))
        await p.getByText("Люди у кассы", { exact: true }).first().click();
    }
    await p.getByLabel("Объектов от").fill("3");
    await expect(p.getByText("Начало диапазона больше конца.")).toBeHidden();
  });
  await test.step("«В диапазоне» и запись", async () => {
    await p.getByRole("button", { name: "В диапазоне" }).click();
    await expect(
      p.getByText("Поддетектор сработает, когда число объектов в областях будет в диапазоне."),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Показать план/ }).click();
    await page
      .getByRole("button", { name: /^Применить/ })
      .last()
      .click();
    await expect.poll(async () => (await saved(page, MULTI))["minObjects"]).toBe(3);
    expect((await saved(page, MULTI))["rangeMode"] ?? "in").toBe("in");
  });
});

test("«Пересечение полосы»: ось, направление, ширина и «Показывать линию»", async ({ page, openApp }) => {
  await openSub(page, openApp, "Полоса у ворот");
  const p = panel(page);
  await expect(p.getByText("Ось полосы", { exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "Справа налево (A → B)" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Слева направо (B → A)" })).toBeVisible();
  await expect(p.getByLabel("Ширина полосы")).toHaveValue("8");
  await expect(p.getByText("% высоты кадра")).toBeVisible();
  await expect(p.getByRole("switch", { name: "Показывать линию в окне наблюдения" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(p.getByText("Оператор видит линию поверх видео камеры.")).toBeVisible();
  await expect(p.getByText("Исключения", { exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "Исключение", exact: true })).toBeVisible();
});

test("переход между областями: направление и время перехода", async ({ page, openApp }) => {
  await openSub(page, openApp, "С парковки ко входу");
  const p = panel(page);
  await expect(p.getByRole("button", { name: "Из 1 в 2" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Из 2 в 1" })).toBeVisible();
  await expect(p.getByRole("button", { name: "В обе стороны" })).toHaveAttribute("aria-pressed", "true");
  await expect(
    p.getByText("Поддетектор сработает, когда объект перейдёт из одной области в другую в этом направлении."),
  ).toBeVisible();
  await expect(p.getByText("Время перехода между областями")).toBeVisible();
  await expect(p.getByRole("button", { name: "Исключение", exact: true })).toBeVisible();
});

test("предел трекера и вид «Пересечение полосы» в списке новых", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}`);
  await page.getByRole("tab", { name: /Поддетекторы/ }).click();
  const p = panel(page);
  await expect(p.getByText("Поддетекторы следят не больше чем за 25 объектами одновременно.")).toBeVisible();
  await p.getByRole("button", { name: "Создать поддетектор" }).click();
  await expect(p.getByText("Пересечение полосы", { exact: true })).toBeVisible();
  await expect(p.getByText("Объект прошёл полосу поперёк, с одного края на другой.")).toBeVisible();
});
