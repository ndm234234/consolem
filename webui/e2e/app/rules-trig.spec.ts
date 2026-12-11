import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";
import { main, target, withRules } from "./rules-stand.ts";

// Тупики раздела trig (1d11cd74): поиск действий и события кассы, «Весь домен» у нового события, окно выбора у событий PTZ,
// пустой «Пресет», «Поднять тревогу» — кто увидит тревогу
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const ALARM_STEP = {
  type: "unitAction",
  action: "alarm",
  target: { ...target([]), fromEvent: true },
  params: {},
};
const onDomain = (event: string) => ({
  source: "unit",
  kinds: ["camera"],
  event,
  target: target([{ uid: DOMAIN, area: "domain" }]),
  match: {},
});
async function find(page: Page, list: Locator, q: string) {
  await list.click();
  await page.keyboard.type(q);
  await expect(page.getByText(/^Показано \d+ из \d+$/)).toBeVisible();
}
const found = (page: Page, name: RegExp) => page.locator(".cbx-o").filter({ hasText: name });
async function choose(select: Locator, text: RegExp) {
  const option = select.locator("option").filter({ hasText: text }).first();
  const value = await option.getAttribute("value", { timeout: 2000 }).catch(() => null);
  if (value === null) throw new Error(`В списке нет ${String(text)}`);
  await select.selectOption({ value });
}

test("поиск: «почт» находит письмо, «POS», «чек», «касса» — событие кассы", async ({ page, openApp, stand }) => {
  await openApp();
  const name = "Тупики trig: поиск";
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain("motion")] }], name);
  const acts = main(page).getByRole("combobox", { name: "Добавить действие", exact: true });
  await find(page, acts, "почт");
  await expect(page.locator(".cbx-o")).toHaveCount(1);
  await expect(found(page, /^Отправить письмо/)).toBeVisible();
  await page.keyboard.press("Escape");
  const events = main(page).getByRole("combobox", { name: "Добавить событие", exact: true });
  for (const q of ["POS", "чек", "касса"]) {
    await find(page, events, q);
    await expect(found(page, /источник событий: текст/i).first()).toBeVisible();
    await page.keyboard.press("Escape");
  }
});

test("новое событие берёт «Весь домен» других событий", async ({ page, openApp, stand }) => {
  await openApp();
  const name = "Тупики trig: домен";
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain("motion")] }], name);
  const domain = main(page).getByRole("button", { name: /домена «Домен 1»/ });
  await expect(domain).toHaveCount(1);
  await choose(main(page).getByLabel("Добавить событие", { exact: true }), /^Детектор: пересечение линии$/);
  await expect(main(page).getByLabel("Вид события 2")).toBeVisible();
  await expect(domain).toHaveCount(2);
});

test("событие PTZ: пустой «Пресет» — «любое значение», окно — только поворотные камеры", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const name = "Тупики trig: PTZ";
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain("ptz.moved")] }], name);
  await expect(main(page).getByRole("spinbutton", { name: /Пресет/ })).toHaveAttribute("placeholder", "любое значение");
  await main(page)
    .getByRole("button", { name: /домена «Домен 1»/ })
    .click();
  await expect(
    page.getByText(
      "Окно показывает только поворотные камеры: события PTZ приходят только от них. Числа в окне тоже считают только поворотные камеры.",
    ),
  ).toBeVisible();
});

test("«Поднять тревогу»: роли и пользователи, которые увидят тревогу, и «Кто видит камеру»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByText("Охрана входа ночью", { exact: true }).first().click();
  const note = page.getByText(/^Тревогу видят операторы, роль которых даёт право на тревоги/).first();
  await expect(note).toContainText(
    "Тревогу видят операторы, роль которых даёт право на тревоги и показывает камеру тревоги. " +
      "Эту камеру и тревоги видят роли: «Администратор», «Охрана», «Старший охраны», «Только просмотр». " +
      "Видят камеру, но без права на тревоги: «Пусконаладчик», «Подрядчик», «Диспетчер (старая)». " +
      "Право на тревоги есть, но камеру не видят: «Оператор». " +
      "Тревогу увидят пользователи: 295. " +
      "Ещё 3 видят камеру, но тревогу не увидят: у их ролей нет права на тревоги.",
  );
  await expect(note.getByRole("button", { name: "Показать пользователей" })).toBeVisible();
  // Тревога из события, а не над одной камерой — только роли с правом на тревоги
  const name = "Тупики trig: тревога";
  await withRules(page, stand.url, [{ name, triggers: [onDomain("motion")], steps: [ALARM_STEP] }], name);
  await expect(page.getByText(/^Тревогу видят операторы/).first()).toHaveText(
    /^Тревогу видят операторы, роль которых даёт право на тревоги и показывает камеру тревоги\. Право на тревоги есть у ролей: «Администратор», .*«Оператор».*\.$/,
  );
  // «Кто видит камеру» — вкладка «Доступ» камеры
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByText("Охрана входа ночью", { exact: true }).first().click();
  await page.getByRole("button", { name: "Кто видит камеру" }).first().click();
  // Тревогу увидят 295, ещё 3 видят камеру: «Доступ» считает 298
  await expect(page.getByText(/Видят 298 из \d+ пользователей/).first()).toBeVisible();
});
