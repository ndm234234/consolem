import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Отчёт операции, которая прошла не целиком: общий итог, «Вернуть выполненное», удаление с отказом (F374)
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
/** Камера на сервере со связью: правка проходит */
const GOOD = { uid: id(30000013), name: "Главный вход", ip: "192.168.1.21" };
const NEAR = { uid: id(30000044), name: "Склад офиса", ip: "192.168.1.29" };
/** Камеры на серверах без связи: SERVER_OFFLINE */
const FAR = { uid: id(30000138), name: "Вход филиала", ip: "192.168.3.10", server: id(20000003) };
const FARTHER = { uid: id(30000166), name: "КПП — въезд", ip: "192.168.1.70", server: id(20000005) };
/** Лицензия превышена: включить сервер откажет */
const REFUSED = { uid: id(30000200), name: "Выезд" };

interface Read {
  uid: string;
  version: string;
  name: string;
  properties: Record<string, unknown>;
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Read;
const ipOf = async (url: string, uid: string) => (await read(url, uid)).properties["ip"];
async function post(url: string, body: object) {
  const headers = { "Content-Type": "application/json" };
  expect((await fetch(url, { method: "POST", headers, body: JSON.stringify(body) })).ok).toBe(true);
}
/** Правка другого человека: в стопку отмены этого пользователя она не попадает. */
async function foreign(url: string, uid: string, properties: object) {
  await post(`${url}/test/act-as`, { login: "admin" });
  const { version } = await read(url, uid);
  const answer = await fetch(`${url}/units/${uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
    body: JSON.stringify({ properties }),
  });
  expect(answer.ok).toBe(true);
  await post(`${url}/test/act-as`, { login: "root" });
}
const field = (page: Page) => page.getByRole("region", { name: "Подключение" }).getByLabel(/^IP-адрес/);
const show = (page: Page, uid: string) => page.evaluate(`location.hash = "#node=${uid}&tab=gen"`);
/** Новый адрес каждой камере, затем общий план вкладки. */
async function editAll(page: Page, list: readonly { uid: string; ip: string }[], to: (i: number) => string) {
  for (const [i, { uid, ip }] of list.entries()) {
    await show(page, uid);
    await expect(field(page)).toHaveValue(ip);
    await field(page).fill(to(i));
  }
}
/** Отметить объекты в дереве. */
async function markAll(page: Page, names: readonly string[]) {
  for (const name of names)
    await page
      .getByRole("checkbox", { name: `Отметить «${name}»` })
      .first()
      .click();
}
const openPlan = (page: Page) => page.getByRole("button", { name: "Показать все правки" }).click();
const applyAll = (page: Page) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
/** Новый том хранилища с шифрованием — шагом в план. */
async function addVolume(page: Page) {
  await page.getByRole("button", { name: "Том", exact: true }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByRole("button", { name: "Сгенерировать" }).click();
  await wizard.getByRole("button", { name: "Добавить в план" }).click();
}
const report = (page: Page) => page.getByRole("dialog", { name: /^Отчёт/ });
const sum = (page: Page) => report(page).getByRole("status");
const giveBack = (page: Page, n: number) =>
  report(page).getByRole("button", { name: `Вернуть выполненное (${n})`, exact: true });

test("часть плана не прошла: «Вернуть выполненное» возвращает значения на сервере, а правки — в план", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  await expect(report(page)).toHaveAccessibleName(/применено 1 · не удалось 1$/);
  await expect(sum(page)).toContainText("Сервер применил только часть изменений: 1 из 2.");
  await expect(sum(page)).toContainText("Остальные правки остались в плане.");
  expect(await ipOf(stand.url, GOOD.uid)).toBe("10.0.0.1");

  await giveBack(page, 1).click();
  await expect(page.getByText("Сервер вернул прежние значения: 1 изменение. Все правки снова в плане")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await ipOf(stand.url, GOOD.uid)).toBe(GOOD.ip);
  // Что вернулось, видно и после того, как окно закрылось
  await page.getByRole("button", { name: "Отчёт", exact: true }).click();
  await expect(report(page)).toHaveAccessibleName("Отчёт о возврате: возвращено 1");
  await expect(report(page).getByRole("row").filter({ hasText: GOOD.name })).toContainText("возвращено");
  await expect(sum(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(report(page)).toHaveCount(0);
  await show(page, GOOD.uid);
  await expect(field(page)).toHaveValue("10.0.0.1");

  // Связь вернулась: тот же план проходит целиком, чужих правок в нём нет
  await post(`${stand.url}/test/events`, { type: "unit.link", deviceId: FAR.server, online: true });
  await openPlan(page);
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("row").filter({ hasText: "10.0.0.1" })).toContainText(GOOD.ip);
  await expect(plan.getByRole("row").filter({ hasText: "10.0.0.2" })).toContainText(FAR.ip);
  await expect(plan.getByRole("button", { name: "Оставить моё" })).toHaveCount(0);
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  expect(await ipOf(stand.url, GOOD.uid)).toBe("10.0.0.1");
  expect(await ipOf(stand.url, FAR.uid)).toBe("10.0.0.2");
  await expect(report(page)).toHaveCount(0);
});

test("повтор прошёл частично: одна кнопка возвращает и повтор, и первую операцию", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR, FARTHER], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  await expect(sum(page)).toContainText("Сервер применил только часть изменений: 1 из 3.");
  await post(`${stand.url}/test/events`, { type: "unit.link", deviceId: FAR.server, online: true });
  await report(page).getByRole("button", { name: "Повторить неудачные (2)" }).click();
  await expect(report(page)).toHaveAccessibleName(/повтор: применено 1 · не удалось 1$/);
  await expect(sum(page)).toContainText("Вместе с прошлой попыткой сервер применил только часть изменений: 2 из 3.");
  await giveBack(page, 2).click();
  await expect(page.getByText("Сервер вернул прежние значения: 2 изменения. Все правки снова в плане")).toBeVisible();
  for (const { uid, ip } of [GOOD, FAR, FARTHER]) expect(await ipOf(stand.url, uid)).toBe(ip);
  await openPlan(page);
  await expect(
    page
      .getByRole("dialog")
      .getByRole("row")
      .filter({ hasText: /10\.0\.0\.[123]/ }),
  ).toHaveCount(3);
});

test("объект изменили после операции: «не возвращено» с причиной, чужое значение на месте", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, NEAR, FAR], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  await expect(giveBack(page, 2)).toBeVisible();
  await foreign(stand.url, GOOD.uid, { ip: "10.9.9.9" });
  // Пока правил другой, отчёт мог спросить сервер от его имени: открыть заново
  await report(page).getByRole("button", { name: "Закрыть" }).last().click();
  await page.locator("#hdStatus").getByRole("button").first().click();
  await giveBack(page, 2).click();
  const back = report(page);
  await expect(back).toHaveAccessibleName(/^Отчёт о возврате: возвращено 1 · не возвращено 1$/);
  await expect(sum(page)).toContainText(
    "Сервер вернул только часть изменений: 1 из 2. Возвращённые правки снова в плане.",
  );
  await expect(back.getByRole("row").filter({ hasText: GOOD.name })).toContainText(
    "Объект изменили после этой операции. Сервер оставил новое значение",
  );
  await expect(back.getByRole("button", { name: /^(Вернуть выполненное|Повторить неудачные)/ })).toHaveCount(0);
  expect(await ipOf(stand.url, GOOD.uid)).toBe("10.9.9.9");
  expect(await ipOf(stand.url, NEAR.uid)).toBe(NEAR.ip);
  await back.getByRole("button", { name: "Закрыть" }).last().click();
  await openPlan(page);
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("row").filter({ hasText: "10.0.0.2" })).toHaveCount(1);
  await expect(plan.getByRole("row").filter({ hasText: "10.0.0.1" })).toHaveCount(0);
});

test("ответ на возврат потерялся: консоль находит возврат среди операций, второго не просит", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  let sent = 0;
  await page.route("**/operations/*/revert", async (route) => {
    sent++;
    await route.fetch();
    await route.abort();
  });
  await giveBack(page, 1).click();
  await expect(page.getByText("Сервер вернул прежние значения: 1 изменение. Все правки снова в плане")).toBeVisible();
  expect(sent).toBe(1);
  expect(await ipOf(stand.url, GOOD.uid)).toBe(GOOD.ip);
});

const REVERT = "**/operations/*/revert";
const LIST = /\/operations(\?|$)/;
const down = { status: 502, json: {} };

test("итог возврата неизвестен: правки не потерять, другую операцию не начать, «Узнать итог» находит возврат", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  // Сервер возвращает значения, а ответ и список операций не доходят
  await page.route(REVERT, async (route) => {
    await route.fetch();
    await route.fulfill(down);
  });
  await page.route(LIST, (route) => (route.request().method() === "GET" ? route.fulfill(down) : route.fallback()));
  await giveBack(page, 1).click();
  await expect(sum(page)).toContainText("Консоль не знает, вернул ли сервер прежние значения.");
  await expect(sum(page)).not.toContainText("была другая");
  await expect.poll(() => ipOf(stand.url, GOOD.uid)).toBe(GOOD.ip);
  await report(page).getByRole("button", { name: "Закрыть" }).last().click();
  const status = page.locator("#hdStatus");
  await expect(status).toContainText("итог неизвестен");
  await expect(status.getByRole("button", { name: "Скрыть" })).toBeDisabled();
  // В плане осталась одна правка — открытой камеры
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await applyAll(page);
  await expect(page.getByText("Итог возврата неизвестен. Сначала открыть отчёт и нажать «Узнать итог»")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.unroute(REVERT);
  await page.unroute(LIST);
  await status.getByRole("button").first().click();
  await report(page).getByRole("button", { name: "Узнать итог" }).click();
  await expect(page.getByText("Сервер вернул прежние значения: 1 изменение. Все правки снова в плане")).toBeVisible();
  await openPlan(page);
  await expect(page.getByRole("dialog").getByRole("row").filter({ hasText: "10.0.0.1" })).toHaveCount(1);
});

test("возврат остановился на середине: отчёт говорит, что вернулось, и возвращает остальное", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR, FARTHER], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  await post(`${stand.url}/test/events`, { type: "unit.link", deviceId: FAR.server, online: true });
  await report(page).getByRole("button", { name: "Повторить неудачные (2)" }).click();
  await expect(giveBack(page, 2)).toBeVisible();
  // Повтор сервер вернёт, а до первой операции просьба не дойдёт
  let sent = 0;
  await page.route(REVERT, (route) => (++sent === 2 ? route.fulfill(down) : route.fallback()));
  await giveBack(page, 2).click();
  await expect(report(page)).toHaveAccessibleName(/^Отчёт о возврате: возвращено 1 · не возвращено 1$/);
  await expect(sum(page)).toContainText("Чтобы продолжить возврат, нажать «Вернуть остальное».");
  expect(await ipOf(stand.url, GOOD.uid)).toBe("10.0.0.1");
  expect(await ipOf(stand.url, FAR.uid)).toBe(FAR.ip);
  await report(page).getByRole("button", { name: "Вернуть остальное (1)" }).click();
  await expect(page.getByText("Сервер вернул прежние значения: 2 изменения. Все правки снова в плане")).toBeVisible();
  expect(await ipOf(stand.url, GOOD.uid)).toBe(GOOD.ip);
  await openPlan(page);
  await expect(
    page
      .getByRole("dialog")
      .getByRole("row")
      .filter({ hasText: /10\.0\.0\.[123]/ }),
  ).toHaveCount(3);
});

test("ответ на применение потерялся: отчёт не говорит, что сервер ничего не применил", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, NEAR], (i) => `10.0.0.${i + 1}`);
  await page.route(LIST, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    return route.fulfill(down);
  });
  await openPlan(page);
  await applyAll(page);
  await expect(report(page)).toHaveAccessibleName(/применено 0 · неизвестно 2$/);
  await expect(sum(page)).toContainText("Консоль не знает, применил ли сервер изменения.");
  await expect(report(page).getByRole("row").filter({ hasText: GOOD.name })).toContainText("неизвестно");
  expect(await ipOf(stand.url, GOOD.uid)).toBe("10.0.0.1");
  await report(page).getByRole("button", { name: "Повторить неудачные (2)" }).click();
  await expect(page.getByText("Сервер уже применил эти изменения")).toBeVisible();
  await expect(page.getByRole("button", { name: "Показать все правки" })).toHaveCount(0);
});

test("операцию сервер отклонил после отдельного запроса: отчёт называет, что уже применено", async ({
  page,
  openApp,
}) => {
  const CAMERA = id(30000041);
  // Камера без своего сервера: его поле не меняют, а приёмник просят отдельным запросом
  await page.route(`**/units/${CAMERA}`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const answer = await route.fetch();
    const unit = (await answer.json()) as { writable?: string[] };
    unit.writable = (unit.writable ?? ["name"]).filter((f) => f !== "serverId");
    return route.fulfill({ response: answer, json: unit });
  });
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD], () => "10.0.0.1");
  await page.evaluate(`location.hash = "#node=${CAMERA}&tab=rec"`);
  await page
    .getByRole("region", { name: "Сервер записи" })
    .getByLabel("Приёмник")
    .selectOption({ label: "Сервер — Офис · кластер Центр" });
  await page.route(LIST, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, json: { code: "BUSY", status: 409, title: "", type: "about:blank" } })
      : route.fallback(),
  );
  await openPlan(page);
  await applyAll(page);
  const before = "Отдельным запросом сервер уже применил: «Сервер записи». Повторять это не нужно.";
  await expect(sum(page)).toContainText("Сервер не выполнил операцию.");
  await expect(sum(page)).toContainText(before);
  await expect(sum(page)).not.toContainText("ничего не применил");
  // И после повтора
  await report(page)
    .getByRole("button", { name: /^Повторить неудачные/ })
    .click();
  await expect(sum(page)).toContainText(before);
});

test("пока консоль просит повтор, возврат и второй повтор не начинаются", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  await applyAll(page);
  await expect(giveBack(page, 1)).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((go) => (release = go));
  const sent: string[] = [];
  await page.route(/\/operations\/[^/]+\/(retry-failed|revert)$/, async (route) => {
    sent.push(new URL(route.request().url()).pathname.split("/").at(-1) ?? "");
    await held;
    await route.fallback();
  });
  const again = report(page).getByRole("button", { name: "Повторить неудачные (1)" });
  await again.click();
  await expect(giveBack(page, 1)).toHaveAttribute("aria-busy", "true");
  await expect(again).toHaveAttribute("aria-busy", "true");
  await giveBack(page, 1).click({ force: true });
  await again.click({ force: true });
  release();
  await expect(report(page)).toHaveAccessibleName(/повтор: применено 0 · не удалось 1$/);
  expect(sent).toEqual(["retry-failed"]);
  expect(await ipOf(stand.url, GOOD.uid)).toBe("10.0.0.1");
  await expect(giveBack(page, 1)).not.toHaveAttribute("aria-busy", "true");
});

test("после операции была другая: кнопки нет, итог говорит почему", async ({ page, openApp, stand }) => {
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, FAR], (i) => `10.0.0.${i + 1}`);
  await openPlan(page);
  // Тот же человек в другой вкладке: стопка отмены у него одна
  let isDone = false;
  await page.route(/\/operations\/[^/]+(\?|$)/, async (route) => {
    const { state } = (await (await route.fetch()).json()) as { state: string };
    if (state === "done" && !isDone) {
      isDone = true;
      const { version } = await read(stand.url, NEAR.uid);
      await fetch(`${stand.url}/units/${NEAR.uid}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
        body: JSON.stringify({ properties: { ip: "10.9.9.9" } }),
      });
    }
    await route.fallback();
  });
  await applyAll(page);
  await expect(sum(page)).toContainText("Вернуть применённое нельзя: после этой операции была другая");
  await expect(report(page).getByRole("button", { name: /^Вернуть/ })).toHaveCount(0);
});

test("пароль сервер не вернёт: причина видна до нажатия, в число кнопки он не входит", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${NEAR.uid}&tab=gen`);
  await editAll(page, [NEAR, FAR], (i) => `10.0.0.${i + 1}`);
  await show(page, GOOD.uid);
  await expect(field(page)).toHaveValue(GOOD.ip);
  await page.getByRole("region", { name: "Подключение" }).getByLabel("Пароль", { exact: true }).fill("secret-1");
  await openPlan(page);
  await applyAll(page);
  await expect(giveBack(page, 1)).toBeVisible();
  await expect(sum(page)).toContainText("Вернуть нельзя: 1.");
  await report(page)
    .getByRole("button", { name: /^Применено/ })
    .click();
  const secret = report(page).getByRole("row").filter({ hasText: GOOD.name });
  await expect(secret).toContainText("Вернуть нельзя: сервер не хранит прежний пароль или ключ");
  await expect(report(page).getByRole("row").filter({ hasText: NEAR.name })).not.toContainText("Вернуть нельзя");
  await giveBack(page, 1).click();
  await expect(report(page)).toHaveAccessibleName(/^Отчёт о возврате: возвращено 1 · не возвращено 1$/);
  await expect(secret).toContainText("Вернуть нельзя: сервер не хранит прежний пароль или ключ");
  expect(await ipOf(stand.url, NEAR.uid)).toBe(NEAR.ip);
});

test("шаг страницы: возврат убирает созданный том, том снова в плане и создаётся", async ({ page, openApp, stand }) => {
  const OFFICE = id(50000001);
  const volumes = async () => {
    const answer = await fetch(`${stand.url}/units?parentId=${OFFICE}&limit=50`);
    return ((await answer.json()) as { items: Read[] }).items.length;
  };
  await openApp(`#node=${FAR.uid}&tab=gen`);
  const was = await volumes();
  await editAll(page, [FAR], () => "10.0.0.2");
  await page.evaluate(`location.hash = "#node=${OFFICE}&tab=arch"`);
  await addVolume(page);
  await openPlan(page);
  await applyAll(page);
  await expect(giveBack(page, 1)).toBeVisible();
  expect(await volumes()).toBe(was + 1);
  await giveBack(page, 1).click();
  await expect(page.getByText("Сервер вернул прежние значения: 1 изменение. Все правки снова в плане")).toBeVisible();
  expect(await volumes()).toBe(was);
  await post(`${stand.url}/test/events`, { type: "unit.link", deviceId: FAR.server, online: true });
  await openPlan(page);
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  await expect.poll(volumes).toBe(was + 1);
  expect(await ipOf(stand.url, FAR.uid)).toBe("10.0.0.2");
});

test("групповая правка: значения вернулись, плана консоль не обещает", async ({ page, stand }) => {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { units } = JSON.parse(readFileSync(file, "utf8")) as {
    units: { uid: string; properties: object; status?: { observed?: object } }[];
  };
  const fixturePatch = {
    units: units.map((u) => {
      if (u.uid !== GOOD.uid && u.uid !== REFUSED.uid) return u;
      const observed = {
        ...u.status?.observed,
        disabledByRuleId: undefined,
        disabledByRuleAt: undefined,
        ...(u.uid === REFUSED.uid && { licenseExceeded: true }),
      };
      return { ...u, properties: { ...u.properties, enabled: false }, status: { ...u.status, observed } };
    }),
  };
  await post(`${stand.url}/test/reset`, { fixture: "demo", freezeClock: false, fixturePatch });
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${GOOD.uid}&tab=gen`);
  await markAll(page, [GOOD.name, REFUSED.name]);
  await page.getByRole("button", { name: "Включить", exact: true }).click();
  await applyAll(page);
  await expect(sum(page)).toContainText("Сервер применил только часть изменений: 1 из 2.");
  await expect(sum(page)).not.toContainText("план");
  expect((await read(stand.url, GOOD.uid)).properties["enabled"]).toBe(true);
  await giveBack(page, 1).click();
  await expect(page.getByText("Возвращено: 1", { exact: true })).toBeVisible();
  expect((await read(stand.url, GOOD.uid)).properties["enabled"]).toBe(false);
});

/** Удалить обе камеры; сервер отказывает GOOD в первый раз. Ответ — что просили удалить, по запросам. */
async function deleteBoth(page: Page): Promise<string[][]> {
  const asked: string[][] = [];
  await page.route("**/objects/delete", async (route) => {
    const body = route.request().postDataJSON() as { items: { id: string }[] };
    asked.push(body.items.map((x) => x.id));
    if (asked.length > 1) return route.fallback();
    const answer = await route.fetch({
      postData: JSON.stringify({ ...body, items: body.items.filter((x) => x.id !== GOOD.uid) }),
    });
    const { done } = (await answer.json()) as { done: string[] };
    return route.fulfill({ response: answer, json: { done, failed: [{ id: GOOD.uid, code: "IN_USE" }] } });
  });
  await markAll(page, [GOOD.name, NEAR.name]);
  await page.locator("main").getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить… (2)" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("2");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить", exact: true }).click();
  // Дальше запроса часы не мотать: у него свой предел ожидания
  for (let s = 0; s < 15 && !asked.length; s++) await page.clock.runFor(1000);
  await expect(report(page)).toHaveAccessibleName(/удалено 1 · не удалено 1$/);
  return asked;
}

test("удаление с одним отказом: отчёт с причиной, правка неудалённого цела", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD, NEAR], (i) => `10.0.0.${i + 1}`);
  await show(page, GOOD.uid);
  await deleteBoth(page);
  await expect(sum(page)).toContainText(
    "Сервер удалил только часть объектов: 1 из 2. Консоль не может вернуть удалённое.",
  );
  await expect(report(page).getByRole("row").filter({ hasText: GOOD.name })).toContainText(
    "этим пользуются другие объекты или правила",
  );
  await expect(report(page).getByRole("button", { name: /^Вернуть/ })).toHaveCount(0);
  expect((await fetch(`${stand.url}/units/${NEAR.uid}`)).status).toBe(404);
  await report(page).getByRole("button", { name: "Закрыть" }).last().click();
  // Правка неудалённой камеры ждёт, удалённой — снята
  await openPlan(page);
  await expect(page.getByRole("dialog").getByRole("row").filter({ hasText: "10.0.0.1" })).toHaveCount(1);
  await expect(page.getByRole("dialog").getByRole("row").filter({ hasText: "10.0.0.2" })).toHaveCount(0);
});

test("повтор удаления: просит только неудалённый объект и закрывает отчёт", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  const asked = await deleteBoth(page);
  // Пока человек читал отчёт, объект изменили: удаляют его таким, какой он сейчас
  await foreign(stand.url, GOOD.uid, { ip: "10.9.9.9" });
  await report(page).getByRole("button", { name: "Повторить неудачные (1)" }).click();
  await expect(report(page)).toHaveCount(0);
  expect(asked[1]).toEqual([GOOD.uid]);
  expect((await fetch(`${stand.url}/units/${GOOD.uid}`)).status).toBe(404);
});

test("ответ на удаление потерялся: удалённое консоль не называет неудалённым", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  const sent: string[] = [];
  await page.route("**/objects/delete", async (route) => {
    await route.fetch();
    sent.push(route.request().url());
    await route.abort();
  });
  await page.locator("main").getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить", exact: true }).click();
  for (let s = 0; s < 15 && !sent.length; s++) await page.clock.runFor(1000);
  await expect(page.getByText(/— удалено$/)).toBeVisible();
  await expect(report(page)).toHaveCount(0);
  expect((await fetch(`${stand.url}/units/${GOOD.uid}`)).status).toBe(404);
});

test("домен не отвечает: об объектах, которых нет в неполном списке, консоль не говорит «удалено»", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp(`#node=${GOOD.uid}&tab=gen`);
  await editAll(page, [GOOD], () => "10.0.0.1");
  const sent: string[] = [];
  await markAll(page, [GOOD.name, NEAR.name]);
  await page.locator("main").getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить… (2)" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("2");
  const LOST = "**/objects/delete";
  const ONE = new RegExp(`/units/(${GOOD.uid}|${NEAR.uid})$`);
  const MANY = /\/units\?.*ids=/;
  await page.route(LOST, (route) => {
    sent.push(route.request().method());
    return route.fulfill(down);
  });
  await page.route(ONE, (route) => route.fulfill(down));
  await page.route(MANY, (route) =>
    route.fulfill({ json: { items: [], nextCursor: null, unavailable: [{ what: "domain", id: "d1" }] } }),
  );
  await page.getByRole("dialog").getByRole("button", { name: "Удалить", exact: true }).click();
  for (let s = 0; s < 15 && !sent.length; s++) await page.clock.runFor(1000);
  await expect(report(page)).toHaveAccessibleName(/удалено 0 · неизвестно 2$/);
  await expect(sum(page)).toContainText("Консоль не знает, удалил ли сервер объекты: 2.");
  await expect(page.getByText(/— удалено$/)).toHaveCount(0);
  await report(page).getByRole("button", { name: "Повторить неудачные (2)" }).click();
  await expect(report(page)).toHaveAccessibleName(/удалено 0 · неизвестно 2$/);
  // Повтор кончился — только теперь сервер отвечает сам: иначе ответ на этот повтор даст уже он
  await expect(report(page).getByRole("button", { name: "Повторить неудачные (2)" })).not.toHaveAttribute(
    "aria-busy",
    "true",
  );
  // Просить удалить некого: ни одного объекта консоль не видит
  expect(sent).toHaveLength(1);

  for (const url of [LOST, ONE, MANY]) await page.unroute(url);
  expect((await fetch(`${stand.url}/units/${GOOD.uid}`)).status).toBe(200);
  await report(page).getByRole("button", { name: "Повторить неудачные (2)" }).click();
  await expect(report(page)).toHaveCount(0);
  expect((await fetch(`${stand.url}/units/${GOOD.uid}`)).status).toBe(404);
});

const NOT_MADE = "Проверить права на папку. Проверить, какой наибольший размер файла разрешает файловая система диска";
for (const [code, text] of [
  ["UPSTREAM_UNAVAILABLE", `Сервер не создал том. ${NOT_MADE}`],
  ["NO_SPACE", "На диске мало свободного места. Уменьшить размер тома."],
] as const)
  test(`том не создан, код ${code}: причина в отчёте`, async ({ page, openApp }) => {
    await openApp(`#node=${id(50000001)}&tab=arch`);
    await addVolume(page);
    await page.route(/\/operations(\/[^/]+)?(\?|$)/, async (route) => {
      const isNew = route.request().method() === "POST";
      const body = isNew ? (route.request().postDataJSON() as { items: { uid: string }[] }) : null;
      const items = body?.items.map(({ uid }) => ({ uid, action: "none", params: {} }));
      const answer = await route.fetch(items && { postData: JSON.stringify({ ...body, items }) });
      const json = (await answer.json()) as { items?: { state: string; code?: string }[] };
      return route.fulfill({
        response: answer,
        json: { ...json, items: json.items?.map((x) => (x.state === "fail" ? { ...x, code, params: {} } : x)) },
      });
    });
    await page.getByRole("button", { name: /^Показать план/ }).click();
    await applyAll(page);
    await expect(sum(page)).toContainText("Сервер ничего не применил.");
    await expect(report(page).getByRole("row").last()).toContainText(text);
  });

test("мастер хранилища: сервер не создал том — уведомление говорит, что проверить", async ({ page, openApp }) => {
  await openApp(`#node=${id(20000001)}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее" });
  await next.click();
  await wizard.getByLabel("Имя").fill("Архив из мастера");
  await next.click();
  await next.click();
  await page.route(
    (url) => url.pathname === "/units",
    (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ json: { done: [], failed: [{ index: 0, code: "UPSTREAM_UNAVAILABLE", errors: [] }] } })
        : route.fallback(),
  );
  await wizard.getByRole("button", { name: "Создать хранилище" }).click();
  await expect(page.getByText(`Сервер не создал том, поэтому хранилища тоже нет. ${NOT_MADE}`)).toBeVisible();
});
