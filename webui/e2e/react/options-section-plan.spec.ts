import type { Page, Route } from "@playwright/test";
import {
  applyOptions,
  domainsOf,
  foot,
  foreign,
  isOnline,
  openPage,
  openPlan,
  planOf,
  rowOf,
  type,
  undoOptions,
  type Domain,
} from "../options-plan.ts";
import { clickApply, expect, test } from "../stand.ts";

// Окно плана «Опций» в трудных случаях: спор с чужой правкой, отказ части, система без операций, план всей вкладки.
test.use({ ui: "new" });

const SERVER = "20000001-0000-4000-8000-000000000000";
/** Сервер Windows: у него есть переход на летнее время */
const WINDOWS = "20000011-0000-4000-8000-000000000000";
interface Policy {
  pwdMinLength: number;
  singleLogon: boolean;
}
interface Kind {
  kind: string;
  schema: { properties: Record<string, { properties?: Record<string, object> }> };
}
const policyOf = async (url: string) => (await (await fetch(`${url}/access/policy`)).json()) as Policy;
const daysOf = async (url: string) =>
  (await domainsOf(url)).filter(isOnline).map((d) => [d.name, d.properties.keep?.eventsDays] as const);
/** Картинка из одной точки. */
const DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgZGIGAAAOAAfXb+R4AAAAAElFTkSuQmCC";
const promise = "После этого изменения можно отменить.";
const length = (page: Page) => page.getByLabel("Длина пароля, не меньше");
const days = (page: Page) => page.getByLabel("Хранить события");
const said = (page: Page) =>
  page
    .locator(".ttu")
    .filter({ hasText: /^Применено/ })
    .last();

/** Правка политики и правка доменов. */
async function editBoth(page: Page) {
  await type(length(page), "12");
  await openPage(page, "Хранение данных");
  await type(days(page), "60");
}
/** Ответы GET, поправленные как у другой системы. */
const patched = (change: (body: never) => void) => async (route: Route) => {
  if (route.request().method() !== "GET") return route.fallback();
  const response = await route.fetch();
  const json = (await response.json()) as never;
  change(json);
  return route.fulfill({ response, json });
};

test("тот же срок изменил другой администратор: в плане выбирают «Оставить моё» или «Взять с сервера»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=keep");
  await type(days(page), "60");
  const uidOf = async (name: string) => (await domainsOf(stand.url)).find((d) => d.name === name)?.uid ?? "";
  await foreign(stand.url, `/units/${await uidOf("Домен 1")}`, { properties: { keep: { eventsDays: 70 } } });
  await foreign(stand.url, `/units/${await uidOf("Домен 2")}`, { properties: { keep: { eventsDays: 75 } } });
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  const plan = planOf(page);
  await expect(plan).toContainText("выбрать «Оставить моё» или «Взять с сервера»");
  const [mine, theirs] = [
    plan.getByRole("row").filter({ hasText: "70 дн" }),
    plan.getByRole("row").filter({ hasText: "75 дн" }),
  ];
  await expect(mine).toContainText("Хранение данных: Хранить события");
  await expect(mine).toContainText(/90 дн.*70 дн.*60 дн/);
  await mine.getByRole("button", { name: "Оставить моё" }).click();
  await theirs.getByRole("button", { name: "Взять с сервера" }).click();
  await expect(plan.getByRole("button", { name: "Оставить моё" })).toHaveCount(0);
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  await expect(foot(page)).toBeHidden();
  const saved = await daysOf(stand.url);
  expect(saved.find(([name]) => name === "Домен 2")?.[1]).toBe(75);
  expect(new Set(saved.filter(([name]) => name !== "Домен 2").map(([, n]) => n))).toEqual(new Set([60]));
});

test("план всей вкладки знает политику входа: «Вся система» в таблице и в отчёте, ссылка ведёт к опции", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  await editBoth(page);
  await page.evaluate(`location.hash = "#node=${SERVER}&tab=gen"`);
  await foot(page).getByRole("button", { name: "Показать все правки" }).click();
  const plan = page.getByRole("dialog").filter({ hasText: "Все правки вкладки" });
  const n = (await daysOf(stand.url)).length + 1;
  await expect(plan).toContainText(`Все правки вкладки: ${String(n)} изменен`);
  await expect(plan.getByRole("row").filter({ hasText: "Вся система" })).toBeVisible();
  await clickApply(plan.getByRole("button", { name: `Применить (${String(n)})` }));
  // Политика уходит своим запросом, после операции
  await expect.poll(async () => (await policyOf(stand.url)).pwdMinLength).toBe(12);
  await page.getByRole("button", { name: "Отчёт" }).click();
  const row = page.getByRole("dialog").getByRole("row").filter({ hasText: "Длина пароля" });
  await expect(row).toContainText("Вся система");
  await expect(row).not.toContainText("без сервера");
  await row.getByRole("button", { name: "Вся система" }).click();
  await expect(length(page)).toHaveValue("12");
});

test("правка сервера и правка пароля: каждый подвал называет другую, общий план применяет обе", async ({
  page,
  openApp,
  stand,
}) => {
  await page.setViewportSize({ width: 1366, height: 680 });
  await openApp("#opt=sec");
  await type(length(page), "12");
  // Правка только одна, и объекта у неё нет: карточка всё равно её называет
  await page.evaluate(`location.hash = "#node=${WINDOWS}&tab=gen"`);
  await expect(foot(page)).toContainText("Ещё не применено: 1 изменение — «Вся система»");
  await page.getByRole("switch", { name: "Не переходить на летнее время" }).click();
  await expect(foot(page)).toContainText(/Не применено: 1 изменение.*Ещё 1 изменение: «Вся система»/);
  await foot(page).getByRole("button", { name: "«Вся система»" }).click();
  await expect(length(page)).toHaveValue("12");
  await expect(foot(page).getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  await expect(foot(page)).toContainText(/Ещё 1 изменение: «Сервер/);
  // На ноутбуке имя сервера видно целиком: текст подвала обрезают на второй строке
  const name = page.getByRole("button", { name: /^«Сервер/ });
  const text = foot(page).locator(".bk-foot-text").filter({ has: name });
  const [link, box] = [await text.locator(name).boundingBox(), await text.boundingBox()];
  expect((link?.y ?? 0) + (link?.height ?? 0)).toBeLessThanOrEqual((box?.y ?? 0) + (box?.height ?? 0) + 1);
  await foot(page).getByRole("button", { name: "Показать все правки" }).click();
  const plan = page.getByRole("dialog").filter({ hasText: "Все правки вкладки" });
  await clickApply(plan.getByRole("button", { name: "Применить (2)" }));
  await expect.poll(async () => (await policyOf(stand.url)).pwdMinLength).toBe(12);
  const answer = await fetch(`${stand.url}/units/${WINDOWS}`);
  const server = (await answer.json()) as { properties: Record<string, unknown> };
  expect(server.properties["daylightSavingOff"]).toBe(true);
  await expect(foot(page)).toBeHidden();
});

test("политика входа: второе поле сервер не принял — первое названо, и его можно вернуть", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  const was = await policyOf(stand.url);
  await type(length(page), "12");
  await page.getByRole("switch", { name: "Один вход на пользователя" }).click();
  let n = 0;
  await page.route(/\/access\/policy$/, async (route) => {
    if (route.request().method() !== "PATCH" || ++n !== 2) return route.fallback();
    return route.fulfill({ status: 500, contentType: "application/problem+json", json: { code: "INTERNAL" } });
  });
  const plan = await openPlan(page);
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(said(page)).toContainText("Применено: 1 изменение");
  await expect(said(page)).toContainText("Один вход на пользователя");
  await expect(plan, "в плане — то, что осталось").toContainText("План — Опции: 1 изменение");
  expect(await policyOf(stand.url)).toMatchObject({ pwdMinLength: 12, singleLogon: was.singleLogon });
  await undoOptions(page);
  await expect.poll(async () => (await policyOf(stand.url)).pwdMinLength).toBe(was.pwdMinLength);
});

test("один домен отказал, остальные записаны; «Отменить» возвращает и домены, и политику", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  const state = async () => [(await policyOf(stand.url)).pwdMinLength, await daysOf(stand.url)];
  const was = await state();
  await editBoth(page);
  await applyOptions(page);
  expect(await state()).not.toEqual(was);
  await page.locator(".ttu").last().getByRole("button", { name: "Отменить" }).click();
  await expect.poll(state).toEqual(was);

  await openPage(page, "Безопасность");
  await editBoth(page);
  await page.route(/\/operations(\?|$)/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as { items: { uid: string }[] };
    const items = body.items.map((item, i) => (i === 1 ? { uid: item.uid, action: "none", params: {} } : item));
    return route.fulfill({ response: await route.fetch({ postData: JSON.stringify({ ...body, items }) }) });
  });
  await (await openPlan(page)).getByRole("button", { name: /^Применить/ }).click();
  const report = page.getByRole("dialog").filter({ hasText: "Отчёт · Опции" });
  await report.getByRole("button", { name: /^Все/ }).click();
  await expect(report.getByRole("row").filter({ hasText: "Длина пароля" }), "политика ждёт доменов").toContainText(
    "отменено",
  );
  await report.getByRole("button", { name: "Закрыть" }).last().click();
  await expect(foot(page)).toContainText("Не применено: 2 изменения");
  const saved = (await daysOf(stand.url)).map(([, n]) => n);
  expect(saved.filter((n) => n !== 60)).toHaveLength(1);
  expect((await policyOf(stand.url)).pwdMinLength).toBe(8);
});

test("политику изменил другой: «Повторить» в отчёте пишет поверх, а правка во время записи не теряется", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  await editBoth(page);
  const plan = await openPlan(page);
  await foreign(stand.url, "/access/policy", { pwdMinLength: 9 });
  await plan.getByRole("button", { name: /^Применить/ }).click();
  const report = page.getByRole("dialog").filter({ hasText: "Отчёт · Опции" });
  await clickApply(report.getByRole("button", { name: /^Повторить/ }));
  await expect.poll(async () => (await policyOf(stand.url)).pwdMinLength).toBe(12);
  await expect(foot(page)).toBeHidden();
  await page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).last().click();

  // Пока сервер пишет 14, в поле уже 16, а потом снова прежнее 12
  await openPage(page, "Безопасность");
  let free = () => {};
  const held = new Promise<void>((go) => (free = go));
  await page.route(/\/access\/policy$/, async (route) => {
    if (route.request().method() === "PATCH") await held;
    return route.fallback();
  });
  await type(length(page), "14");
  await (await openPlan(page)).getByRole("button", { name: /^Применить/ }).click();
  await page.keyboard.press("Escape");
  await expect(foot(page).getByRole("button", { name: /^Показать план/ })).toBeDisabled();
  await type(length(page), "16");
  await type(length(page), "12");
  free();
  await expect.poll(async () => (await policyOf(stand.url)).pwdMinLength).toBe(14);
  await expect(length(page), "возврат к прежнему — тоже правка").toHaveValue("12");
  const again = await openPlan(page);
  await expect(again.getByRole("row").filter({ hasText: "Длина пароля" })).toContainText(/14 знаков\s*12 знаков/);
  await clickApply(again.getByRole("button", { name: /^Применить/ }));
  await expect(foot(page)).toBeHidden();
  expect((await policyOf(stand.url)).pwdMinLength).toBe(12);
});

test("план показывает «Было» политики с сервера, а не то, с чего правку начали", async ({ page, openApp, stand }) => {
  await openApp("#opt=sec");
  await type(length(page), "12");
  await foreign(stand.url, "/access/policy", { pwdMinLength: 10 });
  const plan = await openPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: "Длина пароля" })).toContainText(/10 знаков\s*12 знаков/);
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  await expect(foot(page)).toBeHidden();
  expect((await policyOf(stand.url)).pwdMinLength).toBe(12);
});

test("«можно отменить»: пароль камеры в черновике вкладки плану раздела не мешает", async ({ page, openApp }) => {
  await openApp("#node=30000013-0000-4000-8000-000000000000&tab=gen");
  await page.locator("main input[type=password]").first().fill("p1");
  await page.keyboard.press("Tab");
  await expect(foot(page)).toContainText("Не применено");
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await openPage(page, "Хранение данных");
  await type(days(page), "60");
  await expect(await openPlan(page)).toContainText(promise);
});

test("система без операций: возврат обещает только план политики", async ({ page, openApp }) => {
  await page.route(
    "**/reference",
    patched(({ capabilities }: { capabilities: { operations: string[] } }) => {
      capabilities.operations = capabilities.operations.filter((o) => !/^(create|revert)Operation$/.test(o));
    }),
  );
  await openApp("#opt=sec");
  await type(length(page), "12");
  await expect(await openPlan(page), "политику консоль возвращает сама").toContainText(promise);
  await planOf(page).getByRole("button", { name: "Назад" }).click();
  await openPage(page, "Хранение данных");
  await type(days(page), "60");
  await expect(await openPlan(page)).not.toContainText(promise);
});

test("домен без связи назван в плане, что бы ни показывал рельс", async ({ page, openApp }) => {
  await openApp("#opt=keep");
  await type(days(page), "60");
  const off = "Нет связи с доменом «Домен 4»";
  await expect(await openPlan(page)).toContainText(off);
  await planOf(page).getByRole("button", { name: "Назад" }).click();
  await page.locator("#domainBtn").click();
  await page.getByRole("menuitemradio").filter({ hasText: "Домен 1" }).click();
  await expect(await openPlan(page)).toContainText(off);
});

test("домен без связи назван и в общем плане вкладки, пока ждёт правка «Опций»", async ({ page, openApp }) => {
  const off = "Нет связи с доменом «Домен 4»";
  await openApp("#opt=keep");
  await type(page.getByRole("spinbutton", { name: "Хранить события" }), "60");
  await page.evaluate(`location.hash = "#node=${WINDOWS}&tab=gen"`);
  await page.getByRole("switch", { name: "Не переходить на летнее время" }).click();
  await foot(page).getByRole("button", { name: "Показать все правки" }).click();
  const plan = page.getByRole("dialog").filter({ hasText: "Все правки вкладки" });
  await expect(plan).toContainText(off);
  await plan.getByRole("button", { name: "Назад" }).click();
  // Правки доменов убрали: общему плану о домене без связи говорить нечего
  await page.evaluate(`location.hash = "#opt=keep"`);
  await foot(page).getByRole("button", { name: "Сбросить" }).click();
  await page.evaluate(`location.hash = "#opt=sec"`);
  await type(length(page), "12");
  await foot(page).getByRole("button", { name: "Показать все правки" }).click();
  await expect(plan).toContainText("Длина пароля");
  await expect(plan).not.toContainText(off);
});

test("домен удалили, пока правка ждала: план говорит об этом", async ({ page, openApp, stand }) => {
  await openApp("#opt=export");
  await page.getByLabel("Ориентация").selectOption({ label: "Альбомная" });
  await expect(foot(page)).toContainText("Не применено: 1 изменение");
  const uid = await page.locator(".xp-dom select").inputValue();
  const other = (await domainsOf(stand.url)).find((d) => d.uid !== uid && isOnline(d));
  await page.route(/\/units(\?|\/)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    if (route.request().url().includes(`/units/${uid}`))
      return route.fulfill({ status: 404, contentType: "application/problem+json", json: { code: "NOT_FOUND" } });
    return patched((body: { items?: { uid: string }[] }) => {
      if (body.items) body.items = body.items.filter((u) => u.uid !== uid);
    })(route);
  });
  // Чужая правка: консоль перечитывает список доменов
  await foreign(stand.url, `/units/${other?.uid ?? ""}`, { properties: { keep: { eventsDays: 33 } } });
  await expect(page.locator(`.xp-dom option[value="${uid}"]`)).toHaveCount(0);
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  await expect(page.getByText(/больше нет\. Его правки сняты/)).toBeVisible();
  await planOf(page).getByRole("button", { name: "Назад" }).click();
  await expect(foot(page)).toBeHidden();
});

test("файл шаблона ждал дольше часа: план называет причину и ведёт к полю", async ({ page, openApp, stand }) => {
  await openApp("#opt=export");
  await page
    .locator(".xp-file")
    .first()
    .locator("input[type=file]")
    .setInputFiles({ name: "fon.png", mimeType: "image/png", buffer: Buffer.from(DOT, "base64") });
  await expect(foot(page)).toContainText("Не применено: 1 изменение");
  await page.route(/\/units\/validate$/, (route) =>
    route.fulfill({
      json: {
        items: [
          {
            index: 0,
            ok: false,
            errors: [{ code: "FILE_EXPIRED", field: "/properties/export/backgroundFileId", message: "" }],
          },
        ],
      },
    }),
  );
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  await expect(planOf(page)).toContainText(/срок загруженного файла вышел\. Выберите файл снова/i);
  expect(await domainsOf(stand.url)).toBeTruthy();
});

test("прежняя система: чего она не объявила или не прислала, того на странице нет", async ({ page, openApp }) => {
  await page.route(
    /\/kinds(\?|$)/,
    patched(({ items }: { items: Kind[] }) => {
      const { ntp, keep } = items.find((k) => k.kind === "domain")?.schema.properties ?? {};
      delete ntp?.properties?.["enabled"];
      Object.assign(keep?.properties?.["sysLogDays"] ?? {}, { minimum: 1 });
    }),
  );
  await page.route(
    /\/units(\?|\/)/,
    patched((body: Partial<Domain> & { items?: Partial<Domain>[] }) => {
      for (const u of body.items ?? [body]) delete u.properties?.alarm?.reactMin;
    }),
  );
  await openApp("#opt=ntp");
  await expect(page.getByRole("switch", { name: "Синхронизировать время серверов" })).toHaveCount(0);
  await expect(page.getByLabel("Сервер времени").first(), "переключателя нет — поле открыто").toBeEnabled();
  await openPage(page, "Хранение данных");
  await expect(rowOf(page, "Хранить системный журнал")).not.toContainText("указать 0");
  await openPage(page, "Обработка тревог");
  await expect(rowOf(page, "Время на реакцию").getByRole("spinbutton")).toHaveValue("5");
  await expect(rowOf(page, "Время на реакцию").getByLabel("Не задано"), "срока сервер не прислал").toHaveCount(0);
  await expect(rowOf(page, "Камера на тревожной раскладке").getByLabel("Не задано")).toBeVisible();
});

test("правило детектора — отдельный запрос: план не обещает «Отменить», и уведомление его не даёт", async ({
  page,
  openApp,
}) => {
  await openApp("#node=30000016-0000-4000-8000-000000000000");
  await page
    .locator("main")
    .getByRole("tab", { name: /^Автоматизация/ })
    .click();
  await page.locator(".drl").getByRole("button", { name: "Записывать видео при срабатывании" }).click();
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText("«Отменить» после применения нет");
  await plan.getByRole("button", { name: /^Применить \(/ }).click();
  await expect(page.getByText(/^Применено: 1 изменение/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Отменить" })).toHaveCount(0);
});
