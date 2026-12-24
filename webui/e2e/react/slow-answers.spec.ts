import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Сервер отвечает медленно, а человек уже щёлкает и печатает: щелчок и ввод попадают туда, куда он смотрит
// (И-96, И-97, И-98 и сдвиги из И-42 в docs/ideas.md). Ответ держит сам сценарий: на быстром стенде ошибок не видно
test.use({ ui: "new" });

const DOMAIN = "10000001-0000-4000-8000-000000000000";
const CAMERA = "30000013-0000-4000-8000-000000000000";
const DETECTOR = "30000016-0000-4000-8000-000000000000";
const FOLDER = "Входные группы";
const PAST = { timeout: 10_000 };

/** Держать ответы на эти запросы, пока сценарий их не отпустит. */
async function hold(page: Page, url: RegExp) {
  let release = () => {};
  let asked = 0;
  const free = new Promise<void>((done) => (release = done));
  await page.route(url, async (route) => {
    asked++;
    await free;
    await route.continue();
  });
  return { release: () => release(), asked: () => asked };
}
const row = (page: Page, name: string | RegExp) => page.getByRole("treeitem", { name });
const check = (page: Page, name: string) => page.getByRole("checkbox", { name: `Отметить «${name}»` }).first();
const login = (page: Page) => page.getByLabel("Имя пользователя");
const INSIDE = /\/tree\/children/;

/** Места строк дерева кадр за кадром: у строки, которую не сдвинули, место одно. */
const watchRows = (page: Page) =>
  page.evaluate(`(() => {
    window.__rows = {};
    const look = () => {
      const now = {};
      for (const el of document.querySelectorAll("#tree [role=treeitem]")) {
        const name = el.querySelector(".nm")?.textContent ?? "";
        (now[name] ??= []).push(Math.round(el.getBoundingClientRect().top));
      }
      for (const [name, tops] of Object.entries(now)) {
        const seen = (window.__rows[name] ??= []);
        if (seen.at(-1) !== tops.join()) seen.push(tops.join());
      }
      requestAnimationFrame(look);
    };
    look();
  })()`);
/** Строки, которые сдвинулись или исчезли: имя → все их места. Тёзка ниже — не сдвиг. */
const movedRows = async (page: Page) => {
  const seen = await page.evaluate<Record<string, string[]>>("window.__rows");
  return Object.fromEntries(
    Object.entries(seen).filter(([, places]) =>
      places.some((now, i) => !`${now},`.startsWith(`${places[i - 1] ?? now},`)),
    ),
  );
};
const frames = (page: Page) =>
  page.evaluate("new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(0))))");

test.describe("галочка папки", () => {
  test.beforeEach(async ({ page, openApp }) => {
    await openApp(`#node=${CAMERA}&tab=gen`);
    await expect(row(page, /1\. Главный вход/).first()).toBeVisible();
    await expect(login(page)).toBeVisible();
  });

  test("видна сразу, а карточка прежней камеры закрыта: набранное уходит в выборку", async ({ page }) => {
    const inside = await hold(page, INSIDE);
    const marked = await hold(page, /\/units\?.*ids=/);
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).toBeChecked();
    await expect(login(page)).toHaveCount(0);
    await expect(page.locator("main")).toContainText("Загрузка…");
    await expect(page.locator("#selBar")).toContainText("Загрузка…");
    inside.release();
    // Что отмечено, уже известно, а сами объекты ещё читаются: выборка не пустая
    await expect(page.locator("#selBar")).toContainText("Отмечено 12");
    await expect(page.locator("main")).toHaveText("Загрузка…");
    marked.release();
    await expect(page.getByRole("heading", { name: "12 объектов" })).toBeVisible();
    await login(page).fill("guard");
    await expect(page.locator("#bulkFoot")).toContainText("Изменится: 1 параметр");
    await expect(page.locator("#tree").getByText("не применено")).toHaveCount(0);
  });

  test("сервер отказал: галочки нет, открыта прежняя карточка", async ({ page }) => {
    let refuse = () => {};
    const said = new Promise<void>((done) => (refuse = done));
    await page.route(INSIDE, async (route) => {
      await said;
      await route.fulfill({ status: 403, json: { status: 403, code: "FORBIDDEN", title: "Forbidden" } });
    });
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).toBeChecked();
    refuse();
    await expect(check(page, FOLDER)).not.toBeChecked();
    await expect(login(page)).toBeVisible();
    await expect(page.locator("#tst .toast-i")).toBeVisible();
    await expect(page.locator("#selBar")).toHaveCount(0);
  });

  test("сняли до ответа: ничего не отмечено, открыта прежняя карточка", async ({ page }) => {
    const inside = await hold(page, INSIDE);
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).toBeChecked();
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).not.toBeChecked();
    await expect(login(page)).toBeVisible();
    const answer = page.waitForResponse(INSIDE);
    inside.release();
    await answer;
    await frames(page);
    await expect(check(page, FOLDER)).not.toBeChecked();
    await expect(page.locator("#selBar")).toHaveCount(0);
    await expect(login(page)).toBeVisible();
  });

  test("Esc до ответа снимает её", async ({ page }) => {
    const inside = await hold(page, INSIDE);
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(login(page)).toBeVisible();
    const answer = page.waitForResponse(INSIDE);
    inside.release();
    await answer;
    await frames(page);
    await expect(page.locator("#selBar")).toHaveCount(0);
    await expect(check(page, FOLDER)).not.toBeChecked();
  });

  test("вторая папка: набранное в выборке на месте, план ждёт её содержимое", async ({ page }) => {
    // Обе папки в окне
    await page.setViewportSize({ width: 1440, height: 1800 });
    await check(page, FOLDER).click();
    await login(page).fill("guard");
    const plan = page.locator("#bulkFoot").getByRole("button", { name: /^Показать план/ });
    await expect(plan).toBeEnabled();
    const inside = await hold(page, INSIDE);
    const second = check(page, "Инвентаризация");
    await second.click();
    await expect(plan).toHaveAttribute("aria-busy", "true");
    await expect(plan).toHaveAttribute("title", "Консоль читает, что внутри отмеченного");
    await expect(login(page)).toHaveValue("guard");
    inside.release();
    await expect(plan).not.toHaveAttribute("aria-busy", "true");
    await expect(login(page)).toHaveValue("guard");
  });

  test("отмечено 12, открыта одна камера: снятая до ответа галочка возвращает её карточку", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1800 });
    await check(page, FOLDER).click();
    const many = page.getByRole("heading", { name: "12 объектов" });
    await expect(many).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(many).toHaveCount(0);
    await expect(login(page)).toBeVisible();
    const inside = await hold(page, INSIDE);
    const second = check(page, "Инвентаризация");
    await second.click();
    await expect(second).toBeChecked();
    await expect(many).toBeVisible();
    await second.click();
    await expect(second).not.toBeChecked();
    await expect(login(page)).toBeVisible();
    await expect(many).toHaveCount(0);
    await expect(page.locator("#selBar")).toContainText("12");
    inside.release();
  });

  test("нашли камеру из папки поиском, пока консоль её читает: второе нажатие снимает галочку", async ({ page }) => {
    // Только содержимое этой папки: остальное поиску нужно
    const inside = await hold(page, /\/tree\/children\?.*40000021-/);
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).toBeChecked();
    await page.locator("#gq").fill("Главный вход");
    await expect(page.locator("#filtHint")).toContainText(/Найдено/);
    await check(page, FOLDER).click();
    await expect(check(page, FOLDER)).not.toBeChecked();
    inside.release();
    await frames(page);
    await page.waitForTimeout(300);
    await expect(check(page, FOLDER)).not.toBeChecked();
    await expect(page.locator("#selBar")).toHaveCount(0);
  });
});

test("галочка папки: до ответа ушли в «Журнал» — отметки поставлены, а раздел прежний", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await expect(row(page, /1\. Главный вход/).first()).toBeVisible();
  const inside = await hold(page, INSIDE);
  await check(page, FOLDER).click();
  await expect(check(page, FOLDER)).toBeChecked();
  await page.getByRole("tab", { name: "Журнал" }).click();
  await expect(page.getByRole("tab", { name: "Журнал" })).toHaveAttribute("aria-selected", "true");
  const answer = page.waitForResponse(INSIDE);
  inside.release();
  await answer;
  await frames(page);
  await expect(page.getByRole("tab", { name: "Журнал" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Оборудование" }).click();
  await expect(page.locator("#selBar")).toContainText("12");
});

test("пробный запуск ждёт, пока консоль читает камеры правила, и говорит об этом", async ({ page, openApp, stand }) => {
  await openApp();
  const unit = (await (await fetch(`${stand.url}/units/${CAMERA}`)).json()) as { name: string };
  const list = (await (await fetch(`${stand.url}/rules`)).json()) as { items: Record<string, unknown>[] };
  const base = list.items.find((r) => r["name"] === "Вход на видеостене по движению") ?? {};
  const own = /^(id|version|created|changed|mute|order|status)/;
  const target = { include: [{ uid: CAMERA }], exclude: [], gone: [], fromEvent: false };
  const res = await fetch(`${stand.url}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...Object.fromEntries(Object.entries(base).filter(([k]) => !own.test(k))),
      name: "Медленные камеры",
      conditions: [],
      triggers: [{ source: "unit", kinds: ["camera"], event: "motion", target, match: {} }],
    }),
  });
  expect(res.status).toBe(201);
  const cameras = await hold(page, /\/units\?.*(kind=camera|ids=)/);
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await row(page, /Медленные камеры/).click();
  await page.getByRole("button", { name: "Пробный запуск…" }).click();
  const dialog = page.getByRole("dialog");
  const run = dialog.getByRole("button", { name: "Запустить пробно" });
  await expect(run).toHaveAttribute("aria-busy", "true");
  await expect(run).toHaveAttribute("title", "Консоль читает устройства правила");
  const sent: string[] = [];
  page.on("request", (r) => r.url().endsWith("/rules/test") && sent.push(r.postData() ?? ""));
  await run.click({ force: true });
  await frames(page);
  expect(sent).toEqual([]);
  cameras.release();
  await expect(run).not.toHaveAttribute("aria-busy", "true");
  await expect(dialog.getByLabel("выберите устройство", { exact: true })).toHaveValue(CAMERA);
  await run.click();
  await expect(dialog).toContainText(unit.name);
  await expect(dialog).not.toContainText("устройство не определено");
  expect(sent.map((body) => (JSON.parse(body) as { events: { deviceId: string }[] }).events[0]?.deviceId)).toEqual([
    CAMERA,
  ]);
});

test.describe("страница не сдвигается под мышью", () => {
  test("карточка детектора: камеру прочитали между нажатием и отпусканием", async ({ page, openApp }) => {
    const camera = await hold(page, new RegExp(`/units/${CAMERA}$|/units\\?.*parentId=30000013`));
    await openApp(`#node=${DETECTOR}`);
    const on = page.locator("main").getByRole("switch", { name: /Включ/ }).first();
    await expect(on).toBeVisible();
    const was = await on.isChecked();
    await on.hover();
    await page.mouse.down();
    camera.release();
    await expect(page.locator("main").getByRole("button", { name: /^Детекторы камеры/ })).toBeVisible();
    await page.mouse.up();
    await expect(on).toBeChecked({ checked: !was });
  });

  test("дерево «Автоматизации»: списки приходят по одному", async ({ page, openApp }) => {
    const late = [
      await hold(page, /\/schedules/),
      await hold(page, /\/day-groups/),
      await hold(page, /\/units\?.*kind=.*(work-step|step)/),
    ];
    await openApp("", "agents");
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    await watchRows(page);
    await expect(row(page, "Обзор")).toBeVisible();
    for (const list of late) {
      await expect.poll(list.asked).toBeGreaterThan(0);
      await frames(page);
      list.release();
      await page.waitForTimeout(150);
    }
    await expect(row(page, /Код по спецификации/)).toBeVisible(PAST);
    for (const name of ["Расписания", "Задания"]) await expect(row(page, name)).toBeVisible();
    expect(await movedRows(page)).toEqual({});
  });

  test("дерево «Автоматизации»: расписания не читаются — правила на экране, запросов не больше обычного", async ({
    page,
    openApp,
  }) => {
    let asked = 0;
    await page.route(/\/schedules/, async (route) => {
      asked++;
      await route.fulfill({ status: 500, json: { status: 500, code: "INTERNAL", title: "Internal" } });
    });
    await openApp();
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    const rule = row(page, /Вход на видеостене по движению/);
    await expect(rule).toBeVisible(PAST);
    await watchRows(page);
    await page.waitForTimeout(1500);
    await expect(rule).toBeVisible();
    expect(await movedRows(page)).toEqual({});
    expect(asked).toBeLessThan(6);
  });

  test("дерево «Автоматизации»: ответа нет вовсе — через 10 с правила всё равно на экране", async ({
    page,
    openApp,
  }) => {
    const never = await hold(page, /\/day-groups/);
    await openApp();
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    await expect.poll(never.asked).toBeGreaterThan(0);
    await expect(row(page, /Вход на видеостене по движению/)).toHaveCount(0);
    await expect(row(page, /Вход на видеостене по движению/)).toBeVisible({ timeout: 15_000 });
    never.release();
  });

  test("дерево камер: пустой группы «Без папки» нет ни на миг", async ({ page, openApp }) => {
    await page.setViewportSize({ width: 1440, height: 1800 });
    const paths = await hold(page, /\/tree\/paths/);
    await openApp(`#node=${DOMAIN}&slice=cam&group=folder`);
    await expect(row(page, FOLDER).first()).toBeVisible();
    await expect.poll(paths.asked).toBeGreaterThan(0);
    await frames(page);
    await watchRows(page);
    await frames(page);
    paths.release();
    await expect(row(page, "Без папки")).toHaveCount(1);
    await frames(page);
    await page.waitForTimeout(300);
    await expect(row(page, "Без папки")).toHaveCount(1);
    expect(await movedRows(page)).toEqual({});
  });
});

test.describe("окно открыли мышью: после закрытия фокус на кнопке, которая его открыла", () => {
  // Safari на Mac по щелчку даёт фокус не кнопке, а тому, в чём она лежит. Здесь так ведёт себя любой браузер
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(`addEventListener("mousedown", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      e.preventDefault();
      const around = button.parentElement.closest("[tabindex]");
      if (around) around.focus();
      else document.activeElement.blur();
    }, true)`);
  });
  test("мастер и окно из меню", async ({ page, openApp }) => {
    await openApp(`#node=${CAMERA}&tab=gen`);
    const main = page.locator("main");
    const add = main.getByRole("button", { name: "Добавить устройства" }).first();
    await add.click();
    await page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).first().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(add).toBeFocused();
    const more = main.getByRole("button", { name: "Ещё" });
    await more.click();
    await page.getByRole("menuitem", { name: /^Удалить/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("окно правила: Esc и «Закрыть»", async ({ page, openApp }) => {
    await openApp();
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    await row(page, /Вход на видеостене по движению/).click();
    const button = page.getByRole("button", { name: "Пробный запуск…" });
    for (const close of [
      () => page.keyboard.press("Escape"),
      () => page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).first().click(),
    ]) {
      await button.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await close();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(button).toBeFocused();
    }
  });
});
