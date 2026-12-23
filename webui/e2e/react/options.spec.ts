import type { Page } from "@playwright/test";
import {
  applyOptions,
  domainsOf,
  foot,
  foreign,
  isOnline,
  openPage,
  openPlan,
  rowOf,
  type,
  undoOptions,
  type Domain,
} from "../options-plan.ts";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Key {
  serial: string;
  domainIds: string[];
  features: { code: string; domains: { domainId: string; limit: number | null }[] }[];
}

/** Включить синхронизацию у всех: выключенная закрывает поля под ней (F352). */
async function syncOn(url: string) {
  for (const d of (await domainsOf(url)).filter(isOnline))
    await foreign(url, `/units/${d.uid}`, { properties: { ntp: { enabled: true } } });
}

test("политика: правка ждёт в плане, «Применить» пишет, «Отменить» возвращает", async ({ page, openApp, stand }) => {
  const length = async () =>
    ((await (await fetch(`${stand.url}/access/policy`)).json()) as { pwdMinLength: number }).pwdMinLength;
  await openApp("#opt=sec");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("8");
  await type(field, "12");
  await expect(foot(page)).toContainText("Не применено: 1 изменение — Безопасность: Длина пароля, не меньше");
  expect(await length(), "до «Применить» сервер прежний").toBe(8);
  const plan = await openPlan(page);
  await expect(plan).toContainText("Вся система");
  await expect(plan.getByRole("row").filter({ hasText: "Длина пароля" })).toContainText(/8 знаков\s*12 знаков/);
  await plan.getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  expect(await length()).toBe(12);
  await undoOptions(page);
  await expect.poll(length).toBe(8);
  await expect(field).toHaveValue("8");
});

test("политику тем временем изменил другой: отчёт ведёт к опции, план показывает новое «Было»", async ({
  page,
  openApp,
  stand,
}) => {
  const policy = async () => (await (await fetch(`${stand.url}/access/policy`)).json()) as { pwdMinLength: number };
  await openApp("#opt=sec");
  await type(page.getByLabel("Длина пароля, не меньше"), "12");
  await openPage(page, "Хранение данных");
  await type(page.getByLabel("Хранить события"), "60");
  const plan = await openPlan(page);
  await foreign(stand.url, "/access/policy", { pwdMinLength: 9 });
  await plan.getByRole("button", { name: /^Применить/ }).click();
  const report = page.getByRole("dialog").filter({ hasText: "Отчёт · Опции" });
  await expect(report).toContainText("не применено");
  expect((await policy()).pwdMinLength, "чужая правка на месте").toBe(9);
  await expect(report.getByRole("button", { name: "Показать в дереве" })).toBeDisabled();
  const refused = report.getByRole("row").filter({ hasText: "Безопасность: Длина пароля, не меньше" });
  await refused.getByRole("button", { name: "Вся система" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Безопасность");
  await expect(page.getByLabel("Длина пароля, не меньше")).toHaveValue("12");
  const again = await openPlan(page);
  const row = again.getByRole("row").filter({ hasText: "Длина пароля" });
  await expect(row).toContainText(/9 знаков\s*12 знаков/);

  // Кроме политики, в плане ничего нет: отчёта нет, окно остаётся и показывает новое «Было»
  await foreign(stand.url, "/access/policy", { pwdMinLength: 10 });
  await again.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText(/изменил(ся|ось|и)/).last()).toBeVisible();
  await expect(row).toContainText(/10 знаков\s*12 знаков/);
  expect((await policy()).pwdMinLength).toBe(10);
  await clickApply(again.getByRole("button", { name: /^Применить/ }));
  await expect(foot(page)).toBeHidden();
  expect((await policy()).pwdMinLength).toBe(12);
});

test("опция домена пишется во все показанные домены; разные значения — строкой на домен", async ({
  page,
  openApp,
  stand,
}) => {
  const days = async () => (await domainsOf(stand.url)).map((d) => d.properties.keep?.eventsDays);
  await openApp("#opt=keep");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("90");
  const before = await days();
  await type(field, "60");
  await applyOptions(page);
  expect((await days()).filter((d) => d === 60).length).toBeGreaterThan(1);
  await undoOptions(page);
  await expect.poll(days).toEqual(before);

  await openPage(page, "Время");
  await syncOn(stand.url);
  const third = (await domainsOf(stand.url)).find((d) => d.name === "Домен 3");
  if (!third) throw new Error("В наборе нет «Домена 3»");
  await foreign(stand.url, `/units/${third.uid}`, { properties: { ntp: { server: "time.local" } } });
  const server = rowOf(page, "Сервер времени");
  await expect(server).toContainText("разные значения");
  await server.getByRole("button", { name: "Всем доменам как в «Домен 1»" }).click();
  await expect(server).not.toContainText("разные значения");
  await expect(server).toContainText("изменено");
  await applyOptions(page);
  const servers = (await domainsOf(stand.url)).filter(isOnline).map((d) => d.properties.ntp?.server);
  expect(new Set(servers)).toEqual(new Set(["pool.ntp.org"]));
});

/** Что показывала строка за всё время: сколько полей и какое значение в первом — `window.seen`. */
const watchFields = (label: string) => `{
  const now = () => {
    const row = [...document.querySelectorAll(".op-row")].find((r) => r.textContent.includes("${label}"));
    const fields = row ? [...row.querySelectorAll("input[type=number]")] : [];
    return fields.length ? fields.length + ": " + fields[0].value : null;
  };
  window.seen = [];
  const look = () => {
    const at = now();
    if (at !== null && at !== window.seen.at(-1)) window.seen.push(at);
    requestAnimationFrame(look);
  };
  look();
}`;

test("опция трёх доменов: пока сервер пишет, у поля одна строка и одно значение", async ({ page, openApp }) => {
  await openApp("#opt=keep");
  const field = page.getByLabel("Хранить события");
  await expect(field).toHaveValue("90");
  await type(field, "60");
  await page.evaluate(watchFields("Хранить события"));
  // Домены отвечают по одному, события о них приходят между ответами, а список доменов — позже всех
  await page.route(/\/units(\/[^/]+|\?.*)$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, route.request().url().includes("?") ? 700 : 300));
    return route.fulfill({ response });
  });
  await applyOptions(page);
  await expect(field).toHaveValue("60");
  await openPage(page, "Время");
  await openPage(page, "Хранение данных");
  await expect(field).toHaveValue("60");
  expect(await page.evaluate("window.seen"), "ни прежнего значения, ни полей на каждый домен").toEqual(["1: 60"]);
});

test("несколько правок одной опции — одна строка плана; вернули прежнее — правки нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=keep");
  const field = page.getByLabel("Хранить события");
  await type(field, "60");
  await expect(foot(page)).toBeVisible();
  await type(field, "90");
  await expect(foot(page)).toBeHidden();
  await type(field, "50");
  await type(field, "45");
  await openPage(page, "Обработка тревог");
  const events = rowOf(page, "События, которые поднимают тревогу").locator(".pf-chip");
  const free = events.and(page.locator("[aria-pressed=false]"));
  const [first, second] = [await free.nth(0).innerText(), await free.nth(1).innerText()];
  await events.filter({ hasText: first }).click();
  await events.filter({ hasText: second }).click();
  const online = (await domainsOf(stand.url)).filter(isOnline).length;
  await expect(foot(page)).toContainText(`Не применено: ${String(2 * online)} изменен`);
  const plan = await openPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: "Хранить события" })).toHaveCount(online);
  await plan.getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  // Отчёт называет каждую правку домена
  await page.getByRole("button", { name: "Отчёт" }).click();
  const report = page.getByRole("dialog").filter({ hasText: "Отчёт · Опции" });
  const own = report.getByRole("row").filter({ hasText: "Домен 1" });
  await expect(own).toHaveCount(2);
  await expect(own.filter({ hasText: "Хранить события" })).toHaveCount(1);
  await expect(own.first()).not.toContainText("без сервера");
  await report.getByRole("button", { name: "Закрыть" }).last().click();
  const saved = (await domainsOf(stand.url)).filter(isOnline);
  expect(new Set(saved.map((d) => d.properties.keep?.eventsDays))).toEqual(new Set([45]));
  expect(new Set(saved.map((d) => d.properties.alarm?.domainEvents?.length))).toEqual(new Set([2]));
});

test("у первого домена значения нет: «Всем доменам как в…» снимает его у остальных, «Отменить» возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  const servers = async () =>
    (await domainsOf(stand.url)).filter(isOnline).map((d) => d.properties.ntp?.server ?? null);
  // openApp начинает с чистого набора, поэтому значение снимаем после него
  await openApp("#opt=ntp");
  await syncOn(stand.url);
  const first = (await domainsOf(stand.url)).find((d) => d.name === "Домен 1");
  if (!first) throw new Error("В наборе нет «Домена 1»");
  await foreign(stand.url, `/units/${first.uid}`, { properties: { ntp: { server: null } } });
  const before = await servers();
  expect(before).toContain(null);
  expect(before.filter(Boolean).length, "у других доменов значение есть").toBeGreaterThan(1);

  const row = rowOf(page, "Сервер времени");
  await row.getByRole("button", { name: `Всем доменам как в «${first.name}»` }).click();
  await expect(row).not.toContainText("разные значения");
  await applyOptions(page);
  expect(await servers()).toEqual(before.map(() => null));
  await undoOptions(page);
  await expect.poll(servers).toEqual(before);
  await expect(row).toContainText("разные значения");
});

test("F372: правки разных страниц — один план и одна операция; «Сбросить» снимает все, «Вернуть» возвращает", async ({
  page,
  openApp,
  stand,
}) => {
  const sent: { items: { uid: string }[] }[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/operations(\?|$)/.test(r.url())) sent.push(r.postDataJSON() as (typeof sent)[0]);
  });
  await openApp("#opt=keep");
  await type(page.getByLabel("Хранить события"), "60");
  await openPage(page, "Безопасность");
  await type(page.getByLabel("Длина пароля, не меньше"), "12");
  await openPage(page, "Шаблон экспорта");
  await page.getByLabel("Ориентация").selectOption({ label: "Альбомная" });
  await openPage(page, "Карты");
  await page
    .locator(".mp-list")
    .getByRole("button", { name: /^OpenStreetMap/ })
    .click();
  await page.getByLabel("Масштаб при открытии").fill("8");
  const online = (await domainsOf(stand.url)).filter(isOnline).length;
  const n = online + 3;
  await expect(foot(page)).toContainText(`Не применено: ${String(n)} изменен`);
  const marked = page.locator("#aside").getByRole("button").filter({ hasText: "не применено" });
  await expect(marked).toHaveCount(4);

  // Страница без правок и опции рабочего места: подвал общий
  await openPage(page, "Язык и формат");
  await foot(page).getByRole("button", { name: "Сбросить" }).click();
  await expect(foot(page)).toBeHidden();
  await expect(marked).toHaveCount(0);
  await page.getByRole("button", { name: "Вернуть", exact: true }).click();
  await expect(marked).toHaveCount(4);

  // Другой раздел правок «Опций» не теряет, и перезагрузка тоже — кроме политики входа
  await page.reload();
  await expect(marked).toHaveCount(3);
  await expect(page.getByText(/Не вернул/)).toContainText("политика входа");
  await openPage(page, "Безопасность");
  await type(page.getByLabel("Длина пароля, не меньше"), "12");
  const plan = await openPlan(page);
  await expect(plan).toContainText(`План — Опции: ${String(n)} изменен`);
  await expect(plan).toContainText("Карты: OpenStreetMap — Масштаб при открытии");
  await expect(plan).toContainText("Шаблон экспорта: Ориентация");
  await plan.getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  await expect(marked).toHaveCount(0);
  expect(
    sent.map((x) => x.items.length),
    "одна операция, по шагу на домен",
  ).toEqual([online]);
  const first = (await domainsOf(stand.url)).find((d) => d.name === "Домен 1")?.properties;
  expect(first).toMatchObject({
    keep: { eventsDays: 60 },
    export: { orientation: "landscape" },
    mapProviders: { osm: { zoomDefault: 8 } },
  });
});

test("F372: строку плана можно убрать, а опция рабочего места сохраняется сразу", async ({ page, openApp, stand }) => {
  await openApp("#opt=region");
  await page.getByLabel("Формат даты").selectOption("ymd");
  await expect(foot(page), "опции рабочего места в план не идут").toBeHidden();
  await openPage(page, "Хранение данных");
  await type(page.getByLabel("Хранить тревоги"), "100");
  await type(page.getByLabel("Хранить события"), "60");
  const plan = await openPlan(page);
  for (;;) {
    const cut = plan.getByRole("row").filter({ hasText: "Хранить тревоги" });
    const left = await cut.count();
    if (!left) break;
    await cut.first().getByRole("button").click();
    await expect(cut).toHaveCount(left - 1);
    await expect(plan.getByRole("button", { name: /^Применить/ })).toBeEnabled();
  }
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  const keep = (await domainsOf(stand.url)).filter(isOnline).map((d) => d.properties.keep);
  expect(keep.every((k) => k?.eventsDays === 60 && k.alarmsDays === 365)).toBe(true);
  await expect(page.getByLabel("Хранить тревоги")).toHaveValue("365");
});

test("D53: срок реакции и срок на раскладке — «Не задано»", async ({ page, openApp, stand }) => {
  const alarms = async () =>
    (await domainsOf(stand.url))
      .filter(isOnline)
      .map(({ properties: { alarm } }) => [alarm?.reactMin, alarm?.onLayoutMin]);
  await openApp("#opt=alarm");
  const react = rowOf(page, "Время на реакцию");
  const layout = rowOf(page, "Камера на тревожной раскладке");
  await expect(react.getByRole("spinbutton")).toHaveValue("5");
  await expect(layout.getByRole("spinbutton")).toHaveValue("3");
  await react.getByLabel("Не задано").click();
  await expect(react.getByRole("spinbutton")).toBeDisabled();
  await expect(react).toContainText("Без срока сервер не отмечает тревогу как пропущенную.");
  await layout.getByLabel("Не задано").click();
  await expect(layout).toContainText("пока тревогу не обработают");
  const plan = await openPlan(page);
  await expect(plan.getByRole("row").filter({ hasText: "Время на реакцию" }).first()).toContainText(
    /5 мин\s*Не задано/i,
  );
  await expect(plan, "домена без связи в таблице нет").toContainText("Нет связи с доменом «Домен 4»");
  await plan.getByRole("button", { name: "Назад" }).click();
  await applyOptions(page);
  for (const pair of await alarms()) expect(pair).toEqual([null, null]);
  await page.reload();
  await expect(react.getByLabel("Не задано")).toBeChecked();
  // Флажок сняли — срок снова есть
  await react.getByLabel("Не задано").click();
  await expect(react.getByRole("spinbutton")).toBeEnabled();
  await type(react.getByRole("spinbutton"), "10");
  await applyOptions(page);
  for (const pair of await alarms()) expect(pair).toEqual([10, null]);
});

test("F348: срок системного журнала 0 — сервер принимает, страница говорит, что будет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=keep");
  const row = rowOf(page, "Хранить системный журнал");
  const note = "Сервер чистит системный журнал по расписанию и каждый раз удаляет все записи.";
  await expect(row).not.toContainText(note);
  await type(row.getByRole("spinbutton"), "0");
  await expect(row).toContainText(note);
  await applyOptions(page);
  const days = (await domainsOf(stand.url)).filter(isOnline).map((d) => d.properties.keep?.sysLogDays);
  expect(new Set(days)).toEqual(new Set([0]));
  await expect(row).toContainText(note);
});

test("F352: синхронизация выключена — сервер времени, период и IP-устройства закрыты с причиной", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=ntp");
  await syncOn(stand.url);
  const under = [
    page.getByLabel("Сервер времени"),
    page.getByLabel("Синхронизировать каждые"),
    page.getByRole("switch", { name: "Также на IP-устройствах" }),
  ];
  for (const field of under) await expect(field).toBeEnabled();
  const on = page.getByRole("switch", { name: "Синхронизировать время серверов" });
  await on.click();
  for (const field of under) await expect(field).toBeDisabled();
  await expect(rowOf(page, "Сервер времени").locator("[title^='Сначала включить']")).toHaveAttribute(
    "title",
    "Сначала включить «Синхронизировать время серверов»",
  );
  // Адрес сервера остаётся: включить можно снова
  await expect(under[0] ?? page.locator("none")).toHaveValue("pool.ntp.org");
  await applyOptions(page);
  const saved = (await domainsOf(stand.url)).filter(isOnline).map((d) => d.properties.ntp);
  for (const ntp of saved) expect(ntp).toMatchObject({ enabled: false, server: "pool.ntp.org" });
  await on.click();
  for (const field of under) await expect(field).toBeEnabled();

  // Выключена только в одном домене: закрыта строка этого домена
  await foot(page).getByRole("button", { name: "Сбросить" }).click();
  await syncOn(stand.url);
  const second = (await domainsOf(stand.url)).find((d) => d.name === "Домен 2");
  await foreign(stand.url, `/units/${second?.uid ?? ""}`, { properties: { ntp: { enabled: false } } });
  const server = rowOf(page, "Сервер времени").locator(".op-dom");
  await expect(server.filter({ hasText: "Домен 1" }).getByRole("textbox")).toBeEnabled();
  await expect(server.filter({ hasText: "Домен 2" }).getByRole("textbox")).toBeDisabled();
});

test("F375: часовой пояс сервера и летнее время — в карточке сервера; «Время» ведёт к серверам", async ({
  page,
  openApp,
  stand,
}) => {
  const REMOTE = "20000011-0000-4000-8000-000000000000";
  const remote = async () =>
    ((await (await fetch(`${stand.url}/units/${REMOTE}`)).json()) as { properties: Record<string, unknown> })
      .properties;
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("timezones.list")) asked.push(r.url());
  });
  await openApp(`#node=${REMOTE}&tab=gen`);
  const zone = page.getByLabel("Часовой пояс операционной системы");
  const was = (await remote())["timezoneId"];
  const next = await zone
    .locator(`option:not([value="${String(was)}"])`)
    .first()
    .getAttribute("value");
  await zone.selectOption(next);
  const name = (await zone.locator("option:checked").textContent()) ?? "";
  await page.getByRole("switch", { name: /летнее время/i }).click();
  await foot(page)
    .getByRole("button", { name: /^Показать план/ })
    .click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("row").filter({ hasText: "Часовой пояс" })).toBeVisible();
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  expect(await remote()).toMatchObject({ timezoneId: next, daylightSavingOff: true });

  // На «Время» пояс этого сервера виден отдельно и ведёт к его карточке
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await openPage(page, "Время");
  const zones = page.locator(".op-zones");
  await expect(zones.locator("dt").first(), "пояс назван, как в карточке сервера").toHaveText(name);
  await expect(zones).toContainText(/и ещё \d+ сервер/);
  await zones.getByRole("button", { name: "Сервер — Удалённый офис" }).click();
  await expect(zone).toHaveValue(next ?? "");
  // Список поясов читает команда, и сервер пишет её в журнал: чужие правки её не повторяют
  const before = asked.length;
  await foreign(stand.url, `/units/${REMOTE}`, { properties: { timezoneId: was } });
  await expect(zone).toHaveValue(String(was));
  expect(asked.length).toBe(before);
  // Не Windows: летнее время решает сам пояс
  await openApp("#node=20000001-0000-4000-8000-000000000000&tab=gen");
  await expect(page.getByLabel("Часовой пояс операционной системы")).toBeVisible();
  await expect(page.getByRole("switch", { name: /летнее время/i })).toHaveCount(0);
});

test("F383: совет о времени двух серверов — на «Время» и у камеры Interop, оттуда — переход", async ({
  page,
  openApp,
}) => {
  await openApp("#node=30000136-0000-4000-8000-000000000000&tab=gen");
  const time = page.locator("dl").filter({ hasText: "Время камеры" });
  await expect(time).toContainText("Указать на обоих серверах один сервер времени.");
  // Камеру нашли поиском: его текст не должен спрятать опции, к которым ведёт кнопка
  await page.locator("#gq").fill("Контроль весов");
  await expect(page.locator("#tree mark").first(), "дерево отобрало найденное").toBeVisible();
  await time.getByRole("button", { name: "Открыть «Время»" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Время");
  await expect(page.locator("#gq")).toHaveValue("");
  await expect(rowOf(page, "Сервер времени")).toBeVisible();
  await expect(page.locator(".op-page")).toContainText("указать на обоих серверах один сервер времени");
});

test("длина пароля: окно пароля показывает новую после «Применить», и когда её сменил другой человек", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("8");
  await field.fill("12");
  await field.press("Enter");
  await applyOptions(page);
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  const tree = page.getByRole("tree", { name: "Права" });
  await tree.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("не короче 12 знаков");

  const policy = (await (await fetch(`${stand.url}/access/policy`)).json()) as { version: string };
  const answer = await fetch(`${stand.url}/access/policy`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${policy.version}"` },
    body: JSON.stringify({ pwdMinLength: 10 }),
  });
  expect(answer.status).toBe(200);
  await expect(dialog).toContainText("не короче 10 знаков");
});

test("опция находится в общем поиске", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("combobox", { name: "Поиск" }).fill("Сервер времени");
  await page.getByRole("option", { name: "Сервер времени Время Настройка" }).first().click();
  await expect(page.getByRole("heading", { name: "Время" })).toBeVisible();
});

test("часовой пояс — настройка сервера: общий поиск и поиск опций ведут к поясам серверов, поля у домена нет", async ({
  page,
  openApp,
}) => {
  await openApp();
  await page.getByRole("combobox", { name: "Поиск" }).fill("часовой пояс");
  await page.getByRole("option", { name: "Часовой пояс сервера Время Настройка" }).click();
  await expect(page.getByRole("heading", { name: "Время", exact: true })).toBeVisible();
  const servers = page.locator(".card").filter({ hasText: "Часовые пояса серверов" });
  await expect(servers.getByRole("button").first()).toBeVisible();
  await expect(page.getByLabel("Часовой пояс домена")).toHaveCount(0);

  // Поиск в самих «Опциях» блок не прячет
  await page.getByRole("combobox", { name: "Поиск" }).fill("часовой пояс");
  await expect(page.getByText(/Показано \d+ из/)).toBeVisible();
  await expect(servers.getByRole("button").first()).toBeVisible();
});

test("часовые пояса серверов: сервера, которого ещё нет в домене, в блоке нет", async ({ page, openApp, stand }) => {
  const all = (await (await fetch(`${stand.url}/units?kind=server&limit=200`)).json()) as {
    items: { uid: string; name: string; status: { link: string }; properties: { allocated?: boolean } }[];
  };
  const free = all.items.find((s) => s.properties.allocated === false && s.status.link === "online");
  const own = all.items.find((s) => s.properties.allocated !== false && s.status.link === "online");
  if (!free || !own) throw new Error("В наборе нет нужных серверов");
  await openApp("#opt=ntp");
  await foreign(stand.url, `/units/${own.uid}`, { properties: { timezoneId: "Asia/Yekaterinburg" } });
  await foreign(stand.url, `/units/${free.uid}`, { properties: { timezoneId: "UTC" } });
  const servers = page.locator(".card").filter({ hasText: "Часовые пояса серверов" });
  await expect(servers).toContainText("Asia/Yekaterinburg");
  await expect(servers).not.toContainText(free.name);
  // Ссылка ведёт туда, где пояс меняют
  await servers.getByRole("button", { name: own.name, exact: true }).click();
  await expect(page.getByLabel("Часовой пояс операционной системы")).toBeVisible();
});

test("шаблон PDF: место блока мышью и числом, «Применить»", async ({ page, openApp, stand }) => {
  await openApp("#opt=export");
  const box = page.locator(".xp-sheet .xp-time");
  const at = await box.boundingBox();
  if (!at) throw new Error("нет блока «Дата и время»");
  await page.mouse.move(at.x + 20, at.y + 10);
  await page.mouse.down();
  await page.mouse.move(at.x + 80, at.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  const top = page.getByLabel("Сверху, %");
  await top.fill("88");
  await top.press("Enter");
  await page.getByLabel("Ориентация").selectOption({ label: "Альбомная" });
  await expect(page.getByText("Не применено: 2 изменения")).toBeVisible();
  await applyOptions(page);
  const { items } = (await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: Domain[] };
  const saved = items.find((d) => d.name === "Домен 1")?.properties.export;
  expect(saved?.orientation).toBe("landscape");
  expect(saved?.blocks).toMatchObject({ time: { top: 88 } });
});

/** Спросит ли браузер, если закрыть вкладку сейчас. */
const asksToLeave = async (page: Page) =>
  (await page.evaluate("dispatchEvent(new Event('beforeunload', { cancelable: true }))")) === false;
test("шаблон PDF: закрыть вкладку с правками или с новым файлом — браузер спрашивает", async ({ page, openApp }) => {
  await openApp("#opt=export");
  const pending = foot(page);
  const orientation = page.getByLabel("Ориентация");
  await expect(orientation).toBeVisible();
  expect(await asksToLeave(page)).toBe(false);
  await orientation.selectOption({ label: "Альбомная" });
  await expect(pending).toBeVisible();
  expect(await asksToLeave(page)).toBe(true);
  // Вернул прежнее значение — терять нечего
  await orientation.selectOption({ label: "Книжная" });
  await expect(pending).toBeHidden();
  expect(await asksToLeave(page)).toBe(false);

  const background = page.locator(".xp-file").filter({ has: page.getByText("Фон страницы", { exact: true }) });
  await background.locator("input[type=file]").setInputFiles({
    name: "fon.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(pending).toBeVisible();
  // Правки ждут и в другом разделе
  await page.locator("#tree").getByRole("button", { name: "Время" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Время");
  expect(await asksToLeave(page)).toBe(true);
  await page.locator("#tree").getByRole("button", { name: "Шаблон экспорта" }).click();
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(pending).toBeHidden();
  expect(await asksToLeave(page)).toBe(false);
});

test.describe("лицензии", () => {
  const keys = async (url: string) => ((await (await fetch(`${url}/licenses/keys`)).json()) as { items: Key[] }).items;
  const shared = "AX-PRO-2026-0001";

  test("кто занимает; снять домен с ключа и вернуть", async ({ page, openApp, stand }) => {
    await openApp("#opt=lic");
    const card = page.getByRole("group", { name: `Ключ ${shared}` });
    await card.getByRole("button", { name: "Кто занимает: 2" }).click();
    await expect(card.locator(".lic-ownc")).toHaveText(["Маскирование людей 1", "Маскирование людей 2"]);

    const before = await keys(stand.url);
    await card.getByRole("button", { name: "Снять с ключа: Домен 2" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("эти устройства перестанут работать");
    await ask.getByRole("textbox").fill("1");
    await ask.getByRole("button", { name: "Снять с ключа" }).click();
    await expect(page.getByRole("group", { name: "Без ключа" })).toContainText("Домен 2");
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(page.getByRole("group", { name: "Без ключа" })).toBeHidden();
    const limits = (list: Key[]) =>
      list.map((k) => [k.domainIds, k.features.map((f) => f.domains.map((d) => d.limit))]);
    expect(limits(await keys(stand.url))).toEqual(limits(before));
  });

  test("мастер: лимит домена", async ({ page, openApp, stand }) => {
    await openApp("#opt=lic");
    await page
      .getByRole("group", { name: `Ключ ${shared}` })
      .getByRole("button", { name: "Домены и лимиты…" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Далее" }).click();
    const limit = dialog.getByLabel("Домен 2, Камеры: лимит");
    await limit.fill("");
    await expect(dialog.getByRole("button", { name: "Далее" })).toBeDisabled();
    await limit.fill("10");
    await expect(dialog).toContainText("занято 12, лимит 10 — 2 камеры останутся без лицензии");
    await dialog.getByRole("button", { name: "Далее" }).click();
    await dialog.getByRole("button", { name: "Сохранить" }).click();
    await expect(dialog).toBeHidden();
    const cameras = (await keys(stand.url))[0]?.features.find((f) => f.code === "cameras");
    expect(cameras?.domains.map((d) => d.limit)).toEqual([null, 10]);
  });

  test("мастер: занятый серийный номер — отказ; удалить ключ и вернуть", async ({ page, openApp, stand }) => {
    await openApp("#opt=lic");
    await page.getByRole("button", { name: "Добавить ключ…" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Серийный номер", { exact: true }).click();
    await dialog.getByLabel("Серийный номер", { exact: true }).last().fill("FREE-2026-0003");
    await dialog.getByRole("button", { name: "Активировать ключ" }).click();
    await expect(dialog.getByRole("alert")).toContainText("уже есть в списке ключей");
    // Закрыли — черновик ждёт внизу, и после перезагрузки тоже; серийного номера в браузере нет
    await dialog.getByRole("button", { name: /^Закрыть/ }).click();
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("FREE-2026-0003");
    await page.reload();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(dialog.getByLabel("Серийный номер", { exact: true }).last()).toHaveValue("");
    await expect(dialog.getByText("Ввести серийный номер снова. Черновик не хранит его")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Активировать ключ" })).toBeDisabled();
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await page.getByRole("button", { name: "Не добавлять" }).click();
    await expect(dialog).toHaveCount(0);

    const card = page.getByRole("group", { name: "Ключ FREE-2026-0003" });
    await card.getByRole("button", { name: "Удалить ключ…" }).click();
    await dialog.getByRole("textbox").fill("1");
    await dialog.getByRole("button", { name: "Удалить ключ", exact: true }).click();
    await expect(card).toBeHidden();
    expect((await keys(stand.url)).map((k) => k.serial)).not.toContain("FREE-2026-0003");
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(card).toBeVisible();
  });
});

test("опция рабочего места: запись в журнал об изменении и об отмене", async ({ page, openApp, stand }) => {
  interface Entry {
    text: string;
    actor: string;
    fields: { change?: { field: string; before: string; after: string } };
  }
  const entries = async () =>
    ((await (await fetch(`${stand.url}/journal?kind=client.set&limit=10`)).json()) as { items: Entry[] }).items;
  await openApp("#opt=region");
  const date = page.getByLabel("Формат даты");
  const before = await date.locator("option:checked").innerText();
  await date.selectOption("ymd");
  const after = await date.locator("option:checked").innerText();
  await expect.poll(async () => (await entries()).length).toBe(1);
  expect((await entries())[0]?.fields.change).toEqual({ field: "Формат даты", before, after });
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(async () => (await entries()).length).toBe(2);
  expect((await entries())[0]?.fields.change).toEqual({ field: "Формат даты", before: after, after: before });
});

test("язык из меню пользователя и из «Опций», тема из шапки: запись в журнал о каждой смене", async ({
  page,
  openApp,
  stand,
}) => {
  const changes = async () => {
    const res = await fetch(`${stand.url}/journal?kind=client.set&limit=10`);
    const { items } = (await res.json()) as { items: { fields: { change?: { before: string; after: string } } }[] };
    return items.map(({ fields: { change } }) => `${change?.before ?? ""} → ${change?.after ?? ""}`);
  };
  await openApp("#opt=region");
  await page.locator("#ubtn").click();
  await page.locator(".upop select").selectOption("en");
  await expect.poll(changes).toEqual(["Русский → English"]);
  await page.keyboard.press("Escape");
  await page.getByLabel("Interface language").selectOption("ru");
  await expect.poll(changes).toEqual(["English → Русский", "Русский → English"]);
  await page.getByRole("button", { name: "Сменить тему" }).click();
  await expect.poll(async () => (await changes())[0]).toBe("Тёмная → Светлая");
});

test("опция рабочего места: система без записи о настройках клиента — запроса нет, опция меняется", async ({
  page,
  openApp,
}) => {
  const sent: string[] = [];
  page.on("request", (r) => r.url().includes("/journal/client-settings") && sent.push(r.method()));
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const all = (await res.json()) as { capabilities: { operations: string[] } };
    const operations = all.capabilities.operations.filter((o) => o !== "recordClientSettings");
    await route.fulfill({ response: res, json: { ...all, capabilities: { ...all.capabilities, operations } } });
  });
  await openApp("#opt=region");
  const date = page.getByLabel("Формат даты");
  await date.selectOption("ymd");
  await expect(page.getByRole("button", { name: "Отменить" })).toBeVisible();
  await expect(date).toHaveValue("ymd");
  expect(sent).toEqual([]);
});

test("правка не сдвигает соседнее поле: щелчок сразу после ввода попадает в него", async ({ page, openApp }) => {
  await openApp("#opt=ntp");
  await page.getByLabel("Синхронизировать время серверов").click();
  const devices = page.getByLabel("Также на IP-устройствах");
  await expect(devices).toBeEnabled();
  await page.getByLabel("Сервер времени").fill("ntp.office.local");
  const box = await devices.boundingBox();
  if (!box) throw new Error("переключателя нет на экране");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 80 });
  await expect(devices).toBeChecked();
  // Домен без связи называет план, а на странице он появится после «Применить»
  const row = rowOf(page, "Сервер времени");
  await expect(row).not.toContainText("Домен 4");
  await applyOptions(page);
  await expect(row).toContainText("Домен 4");
});
