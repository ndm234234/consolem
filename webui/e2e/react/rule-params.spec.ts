import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// План, сводка и «История» называют каждый заполненный параметр действия (находка прохода 2026-12-16)
test.use({ ui: "new" });

interface Kind {
  actions?: { id: string; params?: object }[];
}
const openRule = async (page: Page) => {
  await page
    .getByRole("navigation", { name: "Разделы", exact: true })
    .getByText("Автоматизация", { exact: true })
    .click();
  await page.getByRole("treeitem", { name: "Охрана входа ночью" }).click();
};
const stepOf = (page: Page, n: number) => page.getByRole("group", { name: `Действие ${n}`, exact: true });
const planOf = async (page: Page) => {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  return page.getByRole("dialog", { name: /^План/ });
};

test("пресет: поле говорит, что камера не вернётся, время видно в плане, сводке и «Истории»", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRule(page);
  const step = stepOf(page, 1);
  await step.getByLabel("Вид пункта 1").selectOption("Встать в пресет");
  await step.getByRole("spinbutton", { name: "Пресет №", exact: true }).fill("2");
  const hold = step.getByRole("spinbutton", { name: /^Не отдавать управление, с/ });
  await expect(hold).toHaveAccessibleDescription(/камера останется в пресете: сама она не вернётся/);
  await hold.fill("120");
  const said = "пресет 2 · Не отдавать управление, с: 120";
  const plan = await planOf(page);
  await expect(plan).toContainText(said);
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(plan).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText(said);
  await page.getByRole("tab", { name: /^История/ }).click();
  await expect(page.getByRole("listitem").or(page.getByRole("row")).filter({ hasText: said }).first()).toBeVisible();
});

test("изменили только параметр без своих слов: план называет было и станет", async ({ page, openApp }) => {
  await openApp();
  await openRule(page);
  const step = stepOf(page, 1);
  await step.getByRole("spinbutton", { name: /^Кадров в секунду/ }).fill("12");
  const plan = await planOf(page);
  const row = plan.getByRole("row", { name: /Действие 1/ });
  await expect(row).toContainText("Кадров в секунду: 12");
  // Кода параметров в плане нет
  await expect(plan).not.toContainText("{");
});

test("Веб-запрос: заголовки в сводке и плане есть, их значения нет", async ({ page, openApp }) => {
  await openApp();
  await openRule(page);
  await stepOf(page, 1).getByLabel("Вид пункта 1").selectOption("Веб-запрос");
  const step = stepOf(page, 1);
  await step.getByRole("textbox", { name: /^Адрес/ }).fill("http://host.local/a");
  await step.getByRole("textbox", { name: /^Заголовки/ }).fill("Authorization: Bearer abc");
  const plan = await planOf(page);
  await expect(plan).toContainText("Заголовки: значение скрыто");
  await expect(page.getByRole("main")).not.toContainText("Bearer abc");
  await expect(plan).not.toContainText("Bearer abc");
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(plan).toHaveCount(0);
  // Сменили только ключ: план говорит, что значение другое, но не показывает его
  await step.getByRole("textbox", { name: /^Заголовки/ }).fill("Authorization: Bearer xyz");
  await planOf(page);
  await expect(plan).toContainText("Заголовки: другое значение");
  await expect(plan).not.toContainText("Bearer");
});

test("поле изменили, пока консоль дочитывает применённое правило: новая правка не теряется", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRule(page);
  const rate = stepOf(page, 1).getByRole("spinbutton", { name: /^Кадров в секунду/ });
  await rate.fill("12");
  const plan = await planOf(page);
  // Правило уже пришло, и план закрыт, а расписания ещё читаются: запись для консоли не кончилась
  let release = () => {};
  const released = new Promise<void>((done) => {
    release = done;
  });
  let held = 0;
  await page.route(/\/schedules(\?|$)/, async (route) => {
    held++;
    await released;
    await route.continue();
  });
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(plan).toHaveCount(0);
  await expect.poll(() => held).toBeGreaterThan(0);
  // По одной клавише: окно плана, открытое само, забрало бы вторую
  await rate.selectText();
  await rate.pressSequentially("15");
  await expect(plan).toHaveCount(0);
  release();
  await expect(page.getByText(/^Правило применено/)).toBeVisible();
  await expect(rate).toHaveValue("15");
  await planOf(page);
  await expect(plan.getByRole("row", { name: /Действие 1/ })).toContainText("Кадров в секунду: 15");
});

test("ноль — тоже значение, карта — именем, секрет команды в сводке не виден", async ({ page, openApp, stand }) => {
  const at = `${stand.url}/rules`;
  await page.route(/\/kinds(\?|\/|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items?: Kind[] };
    // Команда, у которой система объявила пароль: в наборе такой нет
    for (const k of body.items ?? [])
      for (const a of k.actions ?? [])
        if (a.id === "arm")
          a.params = {
            type: "object",
            properties: { pin: { type: "string", writeOnly: true, "x-label": { text: "ПИН" } } },
          };
    await route.fulfill({ response: res, json: body });
  });
  // Видов с картой в наборе нет: имя по uid проверяет любой объект
  const map = { uid: "30000043-0000-4000-8000-000000000000", name: "Переговорная" };
  await page.route(/\/rules(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch({ url: at });
    const body = (await res.json()) as { items: { name: string; steps: object[] }[] };
    const rule = body.items.find((r) => r.name === "Охрана входа ночью");
    const target = {
      include: [{ uid: "30000013-0000-4000-8000-000000000000" }],
      exclude: [],
      gone: [],
      fromEvent: false,
    };
    if (rule)
      rule.steps = [
        { type: "unitAction", action: "preset", target, params: { preset: 0 } },
        { type: "unitAction", action: "arm", target, params: { pin: "4321" } },
        { source: "client", action: "view", view: "map", mapId: map.uid, roleId: null },
      ];
    await route.fulfill({ response: res, json: body });
  });
  await openApp();
  await openRule(page);
  const main = page.getByRole("main");
  await expect(main).toContainText("пресет 0");
  await expect(main).toContainText("ПИН: значение скрыто");
  await expect(main).toContainText(`показать карту · «${map.name}»`);
  await expect(main).not.toContainText("4321");
});
