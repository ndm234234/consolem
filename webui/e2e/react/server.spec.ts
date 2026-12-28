import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });
const SERVER = "20000001-0000-4000-8000-000000000000";
const OTHER = "20000002-0000-4000-8000-000000000000";
const BOX = "20000013-0000-4000-8000-000000000000";
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const FOUND = "20000014-0000-4000-8000-000000000000";

interface Server {
  domainId: string | null;
  properties: Record<string, unknown>;
  status: { observed: Record<string, unknown> };
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Server;
async function apply(page: Page, n: number) {
  await page.getByRole("button", { name: `Показать план (${n})` }).click();
  const plan = page.getByRole("dialog");
  return { plan, done: () => clickApply(plan.getByRole("button", { name: `Применить (${n})` })) };
}

test("сервер, «Общие»: метка и уровень журнала — одним планом", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=gen`);
  await page.getByRole("button", { name: "edge", exact: true }).click();
  await page.getByLabel("Новая метка").fill("тест");
  await page.getByLabel("Новая метка").press("Enter");
  await page.getByLabel("Уровень журнала").selectOption("DEBUG");
  const { plan, done } = await apply(page, 2);
  await expect(plan.getByText("Уровень журнала до перезапуска")).toBeVisible();
  await done();
  await expect(page.getByText("до перезапуска. После перезапуска сервер вернётся к уровню INFO")).toBeVisible();
  const { properties } = await read(stand.url, SERVER);
  expect(properties["labels"]).toEqual(["gpu", "archive", "edge", "тест"]);
  expect(properties["logLevel"]).toBe("DEBUG");
});

test("сервер, «Журнал»: очистка — после ввода числа файлов и отсчёта", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${SERVER}&tab=gen`);
  await page.getByRole("button", { name: "Очистить журналы сервера…" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("button", { name: "Очистить" })).toBeDisabled();
  await ask.getByRole("textbox").fill("11");
  await ask.getByRole("button", { name: "Очистить" }).click();
  await expect(ask).toBeHidden();
  await page.clock.runFor(11_000);
  await expect(page.getByText("Сервер удалил 11 файлов журнала")).toBeVisible();
  expect((await read(stand.url, SERVER)).properties["logFiles"]).toBe(0);
});

test("сервер, «Службы»: самодиагностика выключается через план", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=svc`);
  await expect(page.getByText("Email — дежурная смена")).toBeVisible();
  await page.getByRole("switch", { name: "Самодиагностика включена" }).click();
  await expect(page.getByText("Самодиагностика выключена, поэтому")).toBeVisible();
  await (await apply(page, 1)).done();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  expect((await read(stand.url, SERVER)).properties["selfDiag"]).toBe(false);
});

test("сервер, «Сеть»: план предупреждает о перезапуске", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=net`);
  await page.getByLabel("Размер диапазона портов").fill("20");
  await expect(page.getByText("Сервер занимает порты 20111–20130.")).toBeVisible();
  await page.getByLabel("Сетевой интерфейс").selectOption("eth0");
  await page.getByLabel("Публичный IP").fill("203.0.113.9");
  await expect(page.getByText("На роутере 203.0.113.9 перенаправить порты 20111–20130 на 10.20.1.10")).toBeVisible();
  const { plan, done } = await apply(page, 3);
  await expect(plan.getByText("перезапустится. На время перезапуска")).toBeVisible();
  await done();
  await expect(page.getByText(/^Применено: .*: 3 изменения/)).toBeVisible();
  expect((await read(stand.url, SERVER)).properties).toMatchObject({ portRangeSize: 20, networkInterface: "eth0" });
});

test("сервер, «Сеть»: ошибка портов и пересечение диапазонов закрывают план", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=net`);
  const size = page.getByLabel("Размер диапазона портов");
  const show = page.getByRole("button", { name: /^Показать план/ });
  const refused = page.getByText("Исправить ошибки на вкладке «Сеть»");
  for (const bad of ["0", ""]) {
    await size.fill(bad);
    await expect(page.getByText(/^Ввести число от/)).toBeVisible();
    await show.click();
    await expect(refused.last()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  // Тот же внешний адрес, что у соседа по домену
  await openApp(`#node=20000003-0000-4000-8000-000000000000&tab=net`);
  await page.getByLabel("Публичный IP").fill("88.78.12.40");
  await size.fill("50");
  await expect(page.getByText(/^Порты .* пересекаются с/)).toBeVisible();
  await show.click();
  await expect(refused).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("сервер, «Веб»: занятый порт, новый адрес в плане", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=web`);
  await page.getByLabel(/^Порт HTTP(?!S)/).fill("554");
  await expect(page.getByText("Этот порт уже занимает поле «Порт RTSP»")).toBeVisible();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(page.getByText("Исправить ошибки на вкладке «Веб, RTSP, ONVIF»")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel(/^Порт HTTP(?!S)/).fill("8080");
  await expect(page.getByText("Этот порт уже занимает")).toHaveCount(0);
  const { plan, done } = await apply(page, 1);
  await expect(plan.getByText("Новый адрес: https://10.20.1.10/ · http://10.20.1.10:8080/")).toBeVisible();
  await done();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  expect((await read(stand.url, SERVER)).properties["webServer"]).toMatchObject({ httpPort: 8080, httpsPort: 443 });
});

test("сервер, «Веб»: негодный сертификат не уходит, нынешний убирают планом", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=web`);
  const file = (name: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from("не PEM") });
  await page.getByLabel("Файл сертификата").setInputFiles(file("a.pem"));
  await page.getByLabel("Файл ключа").setInputFiles(file("a.key"));
  await expect(page.getByText("Файл не в формате PEM")).toBeVisible();
  await expect(page.getByRole("button", { name: /Показать план/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Убрать сертификат" }).click();
  await expect(page.getByText("Консоль уберёт сертификат после «Применить»")).toBeVisible();
  const { plan, done } = await apply(page, 1);
  await expect(plan.getByText("отдельным запросом до операции")).toBeVisible();
  await done();
  await expect(page.getByText(/^Применено: 1 изменение/)).toBeVisible();
  expect((await read(stand.url, SERVER)).status.observed["webCertificate"] ?? null).toBeNull();
  await expect(page.getByText("Сертификата нет, поэтому")).toBeVisible();
});

test("нераспределённый сервер добавляют в домен, сверив отпечаток", async ({ page, openApp, stand }) => {
  await openApp(`#node=${FOUND}&tab=gen`);
  await page.getByRole("button", { name: "Добавить в домен" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByText("Сверьте отпечаток")).toBeVisible();
  await ask.getByRole("button", { name: "Отпечаток совпал, добавить" }).click();
  await expect(page.getByText("Сервер добавлен в «Домен 1»")).toBeVisible();
  expect((await read(stand.url, FOUND)).properties["allocated"]).toBe(true);
  await expect(page.getByRole("button", { name: "Службы", exact: true })).toBeVisible();
});

test("сервер добавляют раньше, чем пришло имя домена: уведомление называет домен", async ({ page, openApp }) => {
  // Ждёт с открытия страницы: предел — время теста, а не одного действия
  const added = page.waitForResponse((r) => r.request().method() === "POST" && /\/operations(\?|$)/.test(r.url()), {
    timeout: 0,
  });
  // Имя домена отвечает после операции
  await page.route(
    (url) => url.pathname.endsWith("/units") && url.searchParams.get("ids") === DOMAIN,
    async (route) => {
      await added;
      await route.continue();
    },
  );
  await openApp(`#node=${FOUND}&tab=gen`);
  await page.getByRole("button", { name: "Добавить в домен" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Отпечаток совпал, добавить" }).click();
  await expect(page.getByText("Сервер добавлен в «Домен 1»")).toBeVisible();
});

test("найденная камера после приёма в домен — новый объект, консоль открывает его", async ({ page, openApp }) => {
  await openApp(`#node=${BOX}&tab=gen`);
  await page.getByRole("button", { name: "Добавить в домен" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Отпечаток совпал, добавить" }).click();
  await expect(page.getByRole("region", { name: "Подключение" })).toBeVisible();
});

test("сервер исключают из домена: он остаётся нераспределённым", async ({ page, openApp, stand }) => {
  await openApp(`#node=${OTHER}&tab=gen`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Исключить из домена" }).click();
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox").fill("1");
  await ask.getByRole("button", { name: "Исключить" }).click();
  await expect(page.getByText("Консоль исключила сервер")).toBeVisible();
  expect((await read(stand.url, OTHER)).properties["allocated"]).toBe(false);
});

test("сервер, «Топология»: узлы списком открывают сервер", async ({ page, openApp }) => {
  await openApp(`#node=${SERVER}&tab=topo`);
  await page.getByText("Узлы списком").click();
  await expect(page.getByRole("button", { name: /Сервер — Цех/ }).first()).toBeVisible();
});

test("домен, «Топология»: узел ведут — соседи тянутся следом", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=topo`);
  const graph = page.getByRole("group", { name: "Топология" });
  const center = graph.getByRole("button", { name: "Центр", exact: true });
  const domain = graph.getByRole("button", { name: "Домен 1", exact: true });
  const place = async (node: typeof center) => {
    const box = await node.locator("circle").first().boundingBox();
    if (!box) throw new Error("узла нет на схеме");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await place(center);
  const was = await place(domain);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y, { steps: 10 });
  await expect
    .poll(async () => Math.hypot((await place(domain)).x - was.x, (await place(domain)).y - was.y))
    .toBeGreaterThan(20);
  await page.mouse.up();
  // Отпущенный узел возвращается к соседям
  await expect.poll(async () => (await place(center)).x).toBeLessThan(from.x + 190);
  await expect(page.locator(".tab.on")).toHaveText("Топология");
});

test("роль сервера: текущая и «Резервный»", async ({ page, openApp }) => {
  await openApp("#node=20000001-0000-4000-8000-000000000000&tab=gen");
  const options = page.getByLabel("Роль").locator("option");
  await expect(options).toHaveCount(2);
  await expect(options.last()).toHaveText("Резервный");
});

// И-55: «Общие» говорили, что устройств у сервера нет, а вкладка «Устройства» показывала его камеры
for (const [where, slice] of [
  ["", ""],
  [" в срезе «Хранилища»", "&slice=arch"],
] as const)
  test(`сервер, «Общие»${where}: об устройствах сказано то же, что на вкладке «Устройства», и ссылка ведёт на неё`, async ({
    page,
    openApp,
  }) => {
    await openApp(`#node=${SERVER}&tab=gen${slice}`);
    const main = page.getByRole("main");
    await expect(main.getByText("записывает видео, запускает службы")).toBeVisible();
    await expect(main.getByText("Устройства этого сервера — на вкладке Устройства.")).toBeVisible();
    await main
      .getByRole("paragraph")
      .filter({ hasText: "Устройства" })
      .getByRole("button", { name: "Устройства" })
      .click();
    await expect(page.locator(".tabs .tab.on")).toHaveText("Устройства");
    await expect(main.getByText("Главный вход").first()).toBeVisible();
  });
