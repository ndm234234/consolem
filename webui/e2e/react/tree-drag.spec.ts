import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Высокое окно: строки виртуального списка все на экране
test.use({ ui: "new", viewport: { width: 1440, height: 4000 } });

const uid = (head: string) => `${head}-0000-4000-8000-000000000000`;
const ENTRY = uid("40000021");
const NIGHT = uid("40000022");
const OFFICE = uid("40000001");
const OTHER_SITES = uid("40000017");
const MAIN = uid("30000013");
const BACK = uid("30000041");

const tree = (page: Page) => page.getByRole("tree");
const chip = (page: Page) => page.locator(".drag-chip");
/** Строка дерева по имени объекта; level — уровень в дереве */
const row = (page: Page, name: string, level?: number) =>
  tree(page)
    .getByRole("treeitem", { ...(level && { level }) })
    .filter({ has: page.locator(".nm", { hasText: new RegExp(`^(\\S+\\. )?${name}$`) }) })
    .first();
const open = async (page: Page, name: string) => {
  await row(page, name).locator(".tw").click();
  await expect(row(page, name)).toHaveAttribute("aria-expanded", "true");
};
async function point(at: Locator) {
  const box = await at.boundingBox();
  if (!box) throw new Error("строки нет на экране");
  return { x: box.x + 110, y: box.y + box.height / 2 };
}
async function grab(page: Page, what: Locator) {
  await what.scrollIntoViewIfNeeded();
  const { x, y } = await point(what);
  await page.mouse.move(x, y);
  await page.mouse.down();
}
async function over(page: Page, what: Locator) {
  const { x, y } = await point(what);
  await page.mouse.move(x, y, { steps: 8 });
}
/** Навести на стрелку строки */
async function arrow(page: Page, what: Locator) {
  const box = await what.locator(".tw").boundingBox();
  if (!box) throw new Error("стрелки нет на экране");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
}
async function dragTo(page: Page, what: Locator, to: Locator) {
  await grab(page, what);
  await over(page, to);
  await page.mouse.up();
}
const server = async <T>(url: string, id: string) => (await (await fetch(`${url}/units/${id}`)).json()) as T;
const folders = async (url: string, id: string) => (await server<{ folders?: string[] }>(url, id)).folders ?? [];
async function apply(page: Page) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
/** «Входные группы» раскрыты: в них Главный вход, он же есть и в «Ночном обходе» */
async function start(page: Page, openApp: (q?: string) => Promise<void>) {
  await openApp();
  await open(page, "Входные группы");
  await expect(row(page, "Главный вход", 3)).toBeVisible();
}

test("перенос мышью: объект уходит только из папки, откуда его тянули; «Отменить» и «Применить»", async ({
  page,
  openApp,
  stand,
}) => {
  await start(page, openApp);
  const was = await folders(stand.url, MAIN);
  await grab(page, row(page, "Главный вход", 3));
  await over(page, row(page, "Ночной обход"));
  // Уже лежит там, но из «Входных групп» уйдёт — это правка
  await expect(chip(page)).toHaveText("Главный вход → «Ночной обход»");
  await over(page, row(page, "Прочие площадки"));
  await expect(chip(page)).toHaveText("Главный вход → «Прочие площадки»");
  await expect(row(page, "Прочие площадки")).toHaveClass(/drop/);
  await expect(row(page, "Главный вход", 3)).toHaveClass(/drag-src/);
  await page.mouse.up();
  await expect(chip(page)).toHaveCount(0);
  await expect(page.getByText("Перенос в «Прочие площадки» ждёт в плане: 1 объект")).toBeVisible();
  await expect(tree(page).locator(".n.acc-flash")).toContainText("Главный вход");
  // Другие папки камеры не раскрылись
  await expect(row(page, "Инвентаризация")).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "Отменить" }).last().click();
  await expect(row(page, "Главный вход", 3)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);

  await dragTo(page, row(page, "Главный вход", 3), row(page, "Прочие площадки"));
  await apply(page);
  const now = await folders(stand.url, MAIN);
  expect(now.toSorted()).toEqual([...was.filter((f) => f !== ENTRY), OTHER_SITES].toSorted());
  expect(now).toContain(NIGHT);
});

test("перенос мышью: Ctrl добавляет; объект внутри папки отдаёт перенос ей", async ({ page, openApp, stand }) => {
  await start(page, openApp);
  const was = await folders(stand.url, BACK);
  await open(page, "Ночной обход");
  await grab(page, row(page, "Запасной вход", 3));
  await over(page, row(page, "Прочие площадки"));
  await expect(chip(page)).toHaveText("Запасной вход → «Прочие площадки»");
  await page.keyboard.down("Control");
  await expect(chip(page)).toHaveText("Добавить ещё и в «Прочие площадки»");
  await page.keyboard.up("Control");
  await expect(chip(page)).toHaveText("Запасной вход → «Прочие площадки»");
  // Камера внутри «Ночного обхода»: принимает папка
  await over(page, row(page, "Ночной обход").locator("xpath=following-sibling::*[1]"));
  await expect(chip(page)).toHaveText("Запасной вход → «Ночной обход»");
  await expect(row(page, "Ночной обход")).toHaveClass(/drop/);
  await page.keyboard.down("Control");
  await page.mouse.up();
  await page.keyboard.up("Control");
  await apply(page);
  expect((await folders(stand.url, BACK)).toSorted()).toEqual([...was, NIGHT].toSorted());
});

test("перенос мышью: несколько отмеченных и «Без папки»", async ({ page, openApp, stand }) => {
  await start(page, openApp);
  const mainWas = await folders(stand.url, MAIN);
  const backWas = await folders(stand.url, BACK);
  await row(page, "Главный вход", 3).click({ modifiers: ["ControlOrMeta"] });
  await row(page, "Запасной вход", 3).click({ modifiers: ["ControlOrMeta"] });
  await expect(tree(page).locator(".n.mark")).not.toHaveCount(0);
  await grab(page, row(page, "Запасной вход", 3));
  await over(page, row(page, "Прочие площадки"));
  await expect(chip(page)).toHaveText("2 объекта → «Прочие площадки»");
  await page.mouse.up();
  // Правка каждого — в его плане
  await page.keyboard.press("Escape");
  for (const [name, id, was] of [
    ["Главный вход", MAIN, mainWas],
    ["Запасной вход", BACK, backWas],
  ] as const) {
    await row(page, name, 3).click();
    await apply(page);
    expect((await folders(stand.url, id)).toSorted()).toEqual(
      [...was.filter((f) => f !== ENTRY), OTHER_SITES].toSorted(),
    );
  }

  await grab(page, row(page, "Запасной вход", 3));
  await over(page, row(page, "Домен 1"));
  await expect(chip(page)).toHaveText("Объект можно перенести только в папку");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  const nofolder = row(page, "Без папки");
  await grab(page, row(page, "Запасной вход", 3));
  await nofolder.scrollIntoViewIfNeeded();
  await over(page, nofolder);
  await expect(chip(page)).toHaveText("Убрать из всех папок");
  await page.mouse.up();
  await apply(page);
  expect(await folders(stand.url, BACK)).toEqual([]);
});

test("перенос мышью: папка — в другую папку и в корень; в свою подпапку и в другой домен нельзя", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const parent = async (id: string) => (await server<{ parentId: string | null }>(stand.url, id)).parentId;
  await dragTo(page, row(page, "Ночной обход"), row(page, "Прочие площадки"));
  await expect(page.getByText("Перенос в «Прочие площадки» ждёт в плане: папка «Ночной обход»")).toBeVisible();
  // Прежней строки больше нет, а сервер ещё ничего не менял
  await expect(row(page, "Ночной обход", 3)).toBeVisible();
  await expect(row(page, "Ночной обход", 2)).toHaveCount(0);
  await expect(tree(page).locator(".n.acc-flash")).toContainText("Ночной обход");
  expect(await parent(NIGHT)).toBeNull();
  await apply(page);
  expect(await parent(NIGHT)).toBe(OTHER_SITES);
  await expect(row(page, "Ночной обход", 3)).toBeVisible();
  await page.keyboard.press("Escape");
  await dragTo(page, row(page, "Ночной обход"), row(page, "Домен 1"));
  await expect(page.getByText("Перенос в корень домена ждёт в плане: папка «Ночной обход»")).toBeVisible();
  await expect(row(page, "Ночной обход", 2)).toBeVisible();
  await apply(page);
  expect(await parent(NIGHT)).toBeNull();
  await page.keyboard.press("Escape");

  await open(page, "Офис на Тверской");
  await open(page, "Главное здание");
  await grab(page, row(page, "Офис на Тверской"));
  await over(page, row(page, "Входная группа"));
  await expect(chip(page)).toHaveText("Нельзя: та же папка, её подпапка или другой домен");
  await expect(row(page, "Входная группа")).toHaveClass(/drop-no/);
  await page.mouse.up();
  expect(await parent(OFFICE)).toBeNull();

  await row(page, "Домен 1").locator(".tw").click();
  await grab(page, row(page, "Домен 2"));
  await over(page, row(page, "Домен 1"));
  await expect(chip(page)).toHaveText("Перетащить можно объекты папок или одну папку");
  await page.mouse.up();
  await grab(page, row(page, "Складской комплекс"));
  await over(page, row(page, "Домен 1"));
  await expect(chip(page)).toHaveText("Папка другого домена");
  await page.mouse.up();
  await expect(chip(page)).toHaveCount(0);
});

test("перенос мышью: галочка у папки отмечает её содержимое, а везут саму папку", async ({ page, openApp, stand }) => {
  await openApp();
  const was = await folders(stand.url, BACK);
  await row(page, "Входные группы").getByRole("checkbox").click();
  await expect(tree(page).locator(".n.mark")).not.toHaveCount(0);
  await grab(page, row(page, "Входные группы"));
  await over(page, row(page, "Прочие площадки"));
  await expect(chip(page)).toHaveText("Входные группы → «Прочие площадки»");
  // Подсказка строки подпись не закрывает
  await page.waitForTimeout(900);
  await expect(page.locator(".tip:visible")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByText("Перенос в «Прочие площадки» ждёт в плане: папка «Входные группы»")).toBeVisible();
  // Выбор держит отмеченные камеры, а план — у папки
  await page.keyboard.press("Escape");
  // Папка уже внутри «Прочих площадок»; такая же есть и в «Домене 2»
  await row(page, "Входные группы", 3).click();
  await apply(page);
  expect((await server<{ parentId: string | null }>(stand.url, ENTRY)).parentId).toBe(OTHER_SITES);
  expect(await folders(stand.url, BACK)).toEqual(was);
});

// И-119: папка раскрывалась под именем, строки уходили вниз, и объект попадал не в ту папку
test("перенос мышью: закрытую папку раскрывает её стрелка, над именем дерево не сдвигается; Esc ничего не меняет, щелчок остаётся щелчком", async ({
  page,
  openApp,
}) => {
  await start(page, openApp);
  const folder = row(page, "Прочие площадки");
  await grab(page, row(page, "Главный вход", 3));
  // Ушли раньше — не раскрывается
  await over(page, row(page, "Ночной обход"));
  await arrow(page, folder);
  await page.waitForTimeout(200);
  // Над именем папка закрыта, сколько ни стой
  await over(page, folder);
  await expect(chip(page)).toHaveText("Главный вход → «Прочие площадки»");
  await page.waitForTimeout(1200);
  await expect(folder).toHaveAttribute("aria-expanded", "false");
  await arrow(page, folder);
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(chip(page)).toHaveCount(0);
  await expect(tree(page).locator(".drag-src, .drop")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  // Щелчки после отмены работают
  await row(page, "Главный вход", 3).click();
  await expect(row(page, "Главный вход", 3)).toHaveAttribute("aria-selected", "true");
  await row(page, "Запасной вход", 3).click({ modifiers: ["Shift"] });
  await expect.poll(() => tree(page).locator(".n.mark").count()).toBeGreaterThanOrEqual(2);
});

test("перенос мышью: у края дерево прокручивается", async ({ page, openApp }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await openApp();
  await open(page, "Входные группы");
  const area = page.locator("#tree");
  await grab(page, tree(page).getByRole("treeitem", { level: 3 }).first());
  const box = await area.boundingBox();
  if (!box) throw new Error("дерева нет");
  await page.mouse.move(box.x + 110, box.y + box.height - 10, { steps: 8 });
  await expect
    .poll(() => area.evaluate((el) => (el as unknown as { scrollTop: number }).scrollTop))
    .toBeGreaterThan(200);
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test("перенос мышью: в виде по серверам папок нет", async ({ page, openApp }) => {
  await openApp();
  await page.locator("#viewBtn").click();
  // Вид сменился: папок в дереве больше нет
  await expect(row(page, "Входные группы")).toHaveCount(0);
  const second = tree(page).getByRole("treeitem", { level: 2 }).first();
  await second.locator(".tw").click();
  await expect(second).toHaveAttribute("aria-expanded", "true");
  const camera = tree(page).getByRole("treeitem", { level: 3 }).first();
  await grab(page, camera);
  await over(page, row(page, "Домен 1"));
  await expect(chip(page)).toHaveText("В этом виде нет папок. Чтобы их увидеть, нажать «Папки» над деревом");
  await page.mouse.up();
});

test("перенос мышью: кнопку отпустили вне страницы или окно потеряло фокус — перенос кончился", async ({
  page,
  openApp,
}) => {
  await start(page, openApp);
  const target = row(page, "Прочие площадки");
  for (const lost of [
    () =>
      page.evaluate(`window.dispatchEvent(new PointerEvent("pointermove", { buttons: 0, clientX: 5, clientY: 5 }))`),
    () => page.evaluate(`window.dispatchEvent(new Event("blur"))`),
  ]) {
    await grab(page, row(page, "Главный вход", 3));
    await over(page, target);
    await expect(chip(page)).toBeVisible();
    await lost();
    await expect(chip(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  }
  // Следующий щелчок — обычный
  await row(page, "Запасной вход", 3).click();
  await expect(row(page, "Запасной вход", 3)).toHaveAttribute("aria-selected", "true");
});

test("перенос мышью: отпустили раньше, чем объекты прочитались, — причину отказа говорит уведомление", async ({
  page,
  openApp,
}) => {
  await openApp();
  await open(page, "Офис на Тверской");
  await page.route(/\/units\?.*ids=/, async (route) => {
    await new Promise((ok) => setTimeout(ok, 600));
    await route.fallback();
  });
  await dragTo(page, row(page, "Офис на Тверской"), row(page, "Главное здание"));
  await expect(page.getByText("Нельзя: та же папка, её подпапка или другой домен")).toBeVisible();
});

test("перенос мышью: папка под своим же курсором не раскрывается", async ({ page, openApp }) => {
  await openApp();
  const folder = row(page, "Ночной обход");
  await grab(page, folder);
  await arrow(page, folder);
  await expect(chip(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(folder).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test("перенос мышью: сервер не перенёс папку — перенос остаётся в плане", async ({ page, openApp, stand }) => {
  await openApp();
  await page.route(/\/operations(\?|$)/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, json: { code: "BUSY", status: 409, title: "", type: "about:blank" } })
      : route.fallback(),
  );
  await dragTo(page, row(page, "Ночной обход"), row(page, "Прочие площадки"));
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByRole("status").filter({ hasText: /\S/ }).first()).toBeVisible();
  await expect(page.getByText(/Правки остались в плане/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row(page, "Ночной обход", 3)).toContainText("не применено");
  expect((await server<{ parentId: string | null }>(stand.url, NIGHT)).parentId).toBeNull();
});

test("перенос мышью: пока ветка читалась, человек открыл другое — консоль его не уводит", async ({ page, openApp }) => {
  await start(page, openApp);
  let release = () => {};
  const held = new Promise<void>((go) => (release = go));
  await page.route(/\/tree\/children/, async (route) => {
    await held;
    await route.fallback();
  });
  await dragTo(page, row(page, "Главный вход", 3), row(page, "Прочие площадки"));
  await expect(page.getByText("Перенос в «Прочие площадки» ждёт в плане: 1 объект")).toBeVisible();
  await row(page, "Запасной вход", 3).click();
  await expect(row(page, "Запасной вход", 3)).toHaveAttribute("aria-selected", "true");
  release();
  await expect(row(page, "Прочие площадки")).toHaveAttribute("aria-expanded", "true");
  await expect(tree(page).locator(".n.acc-flash")).toContainText("Главный вход");
  await expect(row(page, "Запасной вход", 3)).toHaveAttribute("aria-selected", "true");
});

test("перенос мышью: без прав администратора консоль говорит, кто меняет папки", async ({ page, openApp, stand }) => {
  await openApp();
  const headers = { "Content-Type": "application/json" };
  const body = JSON.stringify({ login: "commissioning" });
  expect((await fetch(`${stand.url}/test/act-as`, { method: "POST", headers, body })).ok).toBe(true);
  await page.reload();
  await open(page, "Входные группы");
  await grab(page, tree(page).getByRole("treeitem", { level: 3 }).first());
  await over(page, row(page, "Прочие площадки"));
  await expect(chip(page)).toHaveText("Папки и их состав изменяет только администратор");
  await page.mouse.up();
});

test("перенос мышью: при письме справа налево подпись стоит у курсора", async ({ page, openApp }) => {
  await openApp("?lang=ar-XB");
  const middle = async (name: string) => {
    const box = await row(page, name).locator(".nm").boundingBox();
    if (!box) throw new Error("строки нет на экране");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await middle("Ночной обход");
  const to = await middle("Прочие площадки");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(chip(page)).toContainText("Прочие площадки");
  await expect
    .poll(async () => {
      const box = await chip(page).boundingBox();
      if (!box) return Infinity;
      return Math.max(box.x - to.x, to.x - box.x - box.width);
    })
    .toBeLessThan(20);
  await page.keyboard.press("Escape");
  await page.mouse.up();
});
