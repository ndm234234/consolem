import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const SERVER = "20000001-0000-4000-8000-000000000000";
const FOLDER = "40000001-0000-4000-8000-000000000000";
const DOMAIN = "10000001-0000-4000-8000-000000000000";
interface Unit {
  uid: string;
  kind: string;
  name: string;
  parentId: string | null;
  serverId?: string;
  folders?: string[];
  properties: Record<string, unknown>;
}
const units = async (url: string, query: string) =>
  ((await (await fetch(`${url}/units?limit=1000&${query}`)).json()) as { items: Unit[] }).items;

const wizard = (page: Page) => page.getByRole("dialog").filter({ hasText: "Что добавить" });
const openWizard = async (page: Page, tab?: string) => {
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  if (tab) await wizard(page).getByRole("tab", { name: tab }).click();
};
const apply = async (page: Page) => {
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: /^Добавить \d+ устройств/ }).click();
  // Вопрос о предупреждениях плана
  await page.getByRole("button", { name: /^Добавить \d+$/ }).click();
};
const byAddress = async (page: Page, ip: string) => {
  const form = wizard(page);
  await form.getByLabel("Производитель", { exact: true }).fill("Hikvision");
  await form.getByLabel("Модель", { exact: true }).fill("DS-2CD2143G2");
  await form.getByLabel("IP-адрес", { exact: true }).fill(ip);
};

test("найденное в сети — через план в систему", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await openWizard(page);
  await expect(page.getByText(/Консоль закончила поиск .* Устройств в списке: 5/)).toBeVisible();
  await page.getByPlaceholder("Поиск в найденном").fill("172.19");
  await expect(wizard(page).getByRole("checkbox", { name: /^Отметить: / })).toHaveCount(2);
  await wizard(page).getByLabel("Отметить все").check();
  await page.getByRole("button", { name: "В план (2)" }).click();
  await apply(page);
  await expect(page.getByText("Добавлено устройств: 2").first()).toBeVisible();
  await expect.poll(async () => (await units(stand.url, "q=172.19.24.130")).map((u) => u.kind)).toContain("camera");
  // У добавленного — ссылка на карточку
  await page.getByRole("dialog").getByRole("button", { name: "Перейти" }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("диапазон адресов; план переживает закрытое окно; общее значение для отмеченных", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await openWizard(page, "По адресу");
  await byAddress(page, "10.77.0.1");
  await page.getByRole("button", { name: "Несколько устройств" }).click();
  await wizard(page).getByLabel("Последний IP-адрес").fill("10.77.0.3");
  await wizard(page).getByRole("button", { name: "В план: 3", exact: true }).click();
  await page.getByRole("button", { name: "Закрыть: черновик сохранится" }).click();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.getByLabel("Отметить все").check();
  await page.getByRole("button", { name: "Задать для отмеченных" }).click();
  await page.getByLabel("Первый ID").fill("9001");
  await page.getByLabel("Имя пользователя").fill("admin");
  await page.getByLabel("Пароль", { exact: true }).fill("pw");
  await page.getByRole("button", { name: "Задать 3 строкам" }).click();
  await page.getByRole("button", { name: "Добавить 3 устройства" }).click();
  await page.getByRole("button", { name: "Добавить 3", exact: true }).click();
  await expect(page.getByText("Добавлено устройств: 3").first()).toBeVisible();
  const made = await units(stand.url, "q=10.77.0");
  expect(made.map((u) => u.properties["identifier"]).toSorted()).toEqual(["9001", "9002", "9003"]);
});

test("занятый ID — сразу под полем; в плане поле красное, причина — над строкой", async ({ page, openApp }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await openWizard(page, "По адресу");
  await byAddress(page, "10.79.0.1");
  const id = wizard(page).getByLabel("ID", { exact: true });
  await id.fill("1");
  await expect(wizard(page).getByText("ID «1» уже используется. Ввести другой ID или очистить поле")).toBeVisible();
  await expect(id).toHaveClass(/dev-id-bad/);
  await id.fill("");
  await wizard(page).getByRole("button", { name: "В план", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByText("10.79.0.1").first().click();
  await page.getByLabel(/^ID/).last().fill("1");
  // Как в старой: в заголовке строки и над полями, под полем — нет
  await expect(page.getByText("ID «1» уже используется", { exact: true })).toHaveCount(2);
  await expect(page.getByLabel(/^ID/).last()).toHaveClass(/dev-id-bad/);
});

test("отказ сервера остаётся в плане с причиной", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await openWizard(page, "По адресу");
  await byAddress(page, "10.78.0.1");
  await wizard(page).getByLabel("ID", { exact: true }).fill("7801");
  await wizard(page).getByRole("button", { name: "В план", exact: true }).click();
  // ID занимают, когда план уже проверен
  await page.route(/\/units(\?|$)/, async (route) => {
    const [camera] = await units(stand.url, "kind=camera&fields=identifier");
    const { version } = (await (await fetch(`${stand.url}/units/${camera?.uid ?? ""}`)).json()) as { version: string };
    const body = JSON.stringify({ properties: { identifier: "7801" } });
    const headers = { "Content-Type": "application/json", "If-Match": `"${version}"` };
    if (route.request().method() === "POST")
      await fetch(`${stand.url}/units/${camera?.uid ?? ""}`, { method: "PATCH", headers, body });
    await route.fallback();
  });
  await apply(page);
  await expect(page.getByText("Добавлено 0 · не добавлено 1").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Повторить неудачные (1)" })).toBeVisible();
});

test("RTSP: потоки камеры и регистратор с каналами", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await openWizard(page, "По адресу");
  const form = wizard(page);
  await form.getByLabel("Производитель", { exact: true }).fill("RTSP");
  await page.keyboard.press("Enter");
  await form.getByLabel("RTSP", { exact: true }).fill("rtsp://10.79.0.1/a; rtsp://10.79.0.1/b");
  await form.getByLabel("Название").fill("Двойной поток");
  await form.getByRole("button", { name: "В план", exact: true }).click();
  await form.getByLabel("Каналы").fill("3");
  await form.getByLabel("Каналы").blur();
  await form.getByLabel("Шаблон адреса RTSP").fill("rtsp://10.79.0.2/{канал}");
  await form.getByLabel("Название").fill("Рекордер");
  await form.getByRole("button", { name: "В план", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Добавить 2 устройства" }).click();
  const ask = page.getByRole("button", { name: "Добавить 2", exact: true });
  await ask.click();
  await expect(page.getByText("Добавлено устройств: 2").first()).toBeVisible();
  const camera = (await units(stand.url, "kind=camera&q=" + encodeURIComponent("Двойной поток")))[0];
  expect(camera?.properties["rtspUrl"]).toBe("rtsp://10.79.0.1/a");
  const streams = await units(stand.url, `kind=stream&parentId=${camera?.uid ?? ""}`);
  expect(streams.map((s) => s.properties["rtspUrl"])).toContain("rtsp://10.79.0.1/b");
  const hub = (await units(stand.url, "kind=ipsrv&q=" + encodeURIComponent("Рекордер")))[0];
  const channels = await units(stand.url, `kind=camera&parentId=${hub?.uid ?? ""}`);
  expect(channels.map((c) => c.properties["rtspUrl"]).toSorted()).toEqual(
    [1, 2, 3].map((n) => `rtsp://10.79.0.2/${n}`),
  );
});

test("из файла: готовое в план, неготовое — с причиной", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await openWizard(page, "Из файла");
  const csv =
    "IP-адрес,Порт,Производитель,Модель,Логин,Пароль,ID\n" +
    "10.80.0.1,80,Hikvision,DS-2CD2143G2,a,b,\n10.80.0.2,80,Никто,X,,,\n,,,,,,3/1\n";
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "list.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("list.csv · строк: 3 · можно добавить: 2")).toBeVisible();
  await expect(page.getByRole("row", { name: /Пропуск \(отчёт\)/ }).getByRole("checkbox")).toBeDisabled();
  await page.getByRole("button", { name: "Фильтр списка" }).click();
  await page.getByLabel("Поправить в плане").uncheck();
  await wizard(page).getByLabel("Отметить все").check();
  await page.getByRole("button", { name: "В план (1)" }).click();
  await apply(page);
  await expect.poll(async () => (await units(stand.url, "q=10.80.0.1")).length).toBe(1);
});

test("в папку кладут и новое, и то, что уже в системе", async ({ page, openApp, stand }) => {
  await openApp(`#node=${FOLDER}&tab=gen`);
  await page.getByRole("button", { name: "Добавить в папку" }).click();
  await wizard(page).getByRole("tab", { name: "Уже в системе" }).click();
  const first = wizard(page).locator("tbody tr").first();
  const name = await first.locator("td").nth(1).innerText();
  await first.getByRole("checkbox").check();
  await page.getByRole("button", { name: "В план (1)" }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Добавить 1 устройство" }).click();
  await expect(page.getByText("Положено в папку: 1")).toBeVisible();
  const found = await units(stand.url, `q=${encodeURIComponent(name)}`);
  expect(found.some((u) => u.folders?.includes(FOLDER))).toBe(true);
});

test("одно устройство — сразу в две папки", async ({ page, openApp, stand }) => {
  await openApp(`#node=${FOLDER}&tab=gen`);
  const NAME = "Панорама — холл";
  const OTHER = "40000025-0000-4000-8000-000000000000";
  const put = async () => {
    await page.getByRole("button", { name: "Добавить в папку" }).click();
    await wizard(page).getByRole("tab", { name: "Уже в системе" }).click();
    const row = wizard(page).locator("tbody tr").filter({ hasText: NAME });
    await row.getByRole("checkbox").check();
    await page.getByRole("button", { name: "В план (1)" }).click();
  };
  await put();
  await page.getByRole("button", { name: "Закрыть: черновик сохранится" }).click();
  await page.getByRole("treeitem", { name: "Приоритетные" }).click();
  await expect(page.locator(".hd")).toContainText("Приоритетные");
  await put();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: /^Добавить \d+ устройств/ }).click();
  await expect(page.getByText("Положено в папку: 1")).toBeVisible();
  const [camera] = await units(stand.url, `q=${encodeURIComponent(NAME)}`);
  expect(camera?.folders).toEqual(expect.arrayContaining([FOLDER, OTHER]));
});

test("серверы: поиск по адресу и приём в домен", async ({ page, openApp, stand }) => {
  await openApp(`#node=${DOMAIN}&tab=gen`);
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Серверы…" }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("Адреса серверов").fill("чепуха");
  await box.getByLabel("Адреса серверов").press("Enter");
  await expect(box.getByRole("alert")).toHaveText("Не распознано: чепуха");
  await box.getByLabel("Адреса серверов").fill("10.30.0.13");
  await box.getByRole("button", { name: "Найти" }).click();
  await expect(box.getByText("опрошено 1 · найден: 1")).toBeVisible();
  await box.getByRole("button", { name: "Далее" }).click();
  await box.getByRole("button", { name: "Добавить 1 сервер" }).click();
  const prints = page.getByRole("button", { name: /отпечат|совпад/i });
  await prints.click();
  await expect(box).toHaveCount(0);
  await expect
    .poll(async () =>
      (await units(stand.url, `kind=server&domainId=${DOMAIN}`))
        .filter((s) => s.properties["ip"] === "10.30.0.13")
        .map((s) => s.properties["allocated"] !== false),
    )
    .toEqual([true]);
});

test("под стрелкой сервера — служба", async ({ page, openApp, stand }) => {
  await openApp(`#node=${SERVER}&tab=gen`);
  await page.getByRole("button", { name: "Добавить другое" }).click();
  await page.getByRole("menuitem", { name: "Службу…" }).click();
  // Мастер, как в старой: вид карточкой, затем имя. Email-оповещатель — корневой объект: сервер у него в свойстве
  const box = page.getByRole("dialog", { name: "Добавить службу" });
  await box.getByRole("button", { name: /^Email-оповещатель/ }).click();
  await box.getByRole("button", { name: "Далее" }).click();
  await box.getByLabel("Имя", { exact: true }).fill("Почта охраны");
  await box.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(box).toHaveCount(0);
  await expect
    .poll(async () => (await units(stand.url, "kind=email")).find((u) => u.name === "Почта охраны")?.properties)
    .toMatchObject({ serverId: SERVER });
});

// docs/react-decisions.md, «Сверка 2026-12-12», С-4: старая — js/device-plan.js, planRecRulesCreate
test("без autoRules: новой камере «По движению» правило записи заводит консоль", async ({ page, stand }) => {
  const demo = (await (await fetch(`${stand.url}/reference`)).json()) as { capabilities: { features: string[] } };
  const features = demo.capabilities.features.filter((f) => f !== "autoRules" && f !== "ruleSteps");
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture: "demo",
      freezeClock: false,
      fixturePatch: { reference: { capabilities: { features } } },
    }),
  });
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${DOMAIN}&tab=gen`);
  await openWizard(page, "По адресу");
  await byAddress(page, "10.78.0.1");
  await expect(
    wizard(page).getByText(/^Консоль создаст детектор движения на сервере и правило записи\./),
  ).toBeVisible();
  await wizard(page).getByRole("button", { name: "В план", exact: true }).click();
  await apply(page);
  await expect(page.getByText(/^Консоль создала правило: «.* — запись по движению»$/)).toBeVisible();
  const [camera] = await units(stand.url, "q=10.78.0.1");
  const rules = (
    (await (await fetch(`${stand.url}/rules`)).json()) as { items: { name: string; triggers: unknown[] }[] }
  ).items;
  expect(rules.find((r) => JSON.stringify(r.triggers).includes(camera?.uid ?? "?"))?.name).toBe(
    `${camera?.name} — запись по движению`,
  );
});
