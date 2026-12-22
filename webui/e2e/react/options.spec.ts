import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

interface Domain {
  uid: string;
  name: string;
  properties: {
    keep?: { eventsDays?: number };
    export?: { orientation?: string; fontSize?: number; blocks?: unknown };
  };
}
interface Key {
  serial: string;
  domainIds: string[];
  features: { code: string; domains: { domainId: string; limit: number | null }[] }[];
}

test("политика: запись сразу, «Отменить»", async ({ page, openApp, stand }) => {
  const length = async () =>
    ((await (await fetch(`${stand.url}/access/policy`)).json()) as { pwdMinLength: number }).pwdMinLength;
  await openApp("#opt=sec");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("8");
  await field.fill("12");
  await field.press("Enter");
  await expect.poll(length).toBe(12);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(length).toBe(8);
  await expect(field).toHaveValue("8");
});

test("опция домена пишется во все показанные домены; разные значения — строкой на домен", async ({
  page,
  openApp,
  stand,
}) => {
  const days = async () =>
    ((await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: Domain[] }).items.map(
      (d) => d.properties.keep?.eventsDays,
    );
  await openApp("#opt=keep");
  const field = page.locator(".op-page input[type=number]").first();
  await expect(field).toHaveValue("90");
  const before = await days();
  await field.fill("60");
  await field.press("Enter");
  await expect.poll(async () => (await days()).filter((d) => d === 60).length).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(days).toEqual(before);

  await page.locator("#aside").getByText("Время").click();
  await expect(page.getByText("разные значения")).toBeVisible();
  await page.getByRole("button", { name: "Всем доменам как в «Домен 1»" }).click();
  await expect(page.getByText("разные значения")).toBeHidden();
});

test("опция находится в общем поиске", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("combobox", { name: "Поиск" }).fill("Сервер времени");
  await page.getByRole("option", { name: "Сервер времени Время Настройка" }).first().click();
  await expect(page.getByRole("heading", { name: "Время" })).toBeVisible();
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
  await page.getByRole("button", { name: "Применить" }).click();
  await expect(page.getByText("Не применено")).toBeHidden();
  const { items } = (await (await fetch(`${stand.url}/units?kind=domain`)).json()) as { items: Domain[] };
  const saved = items.find((d) => d.name === "Домен 1")?.properties.export;
  expect(saved?.orientation).toBe("landscape");
  expect(saved?.blocks).toMatchObject({ time: { top: 88 } });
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
    // Закрыли — черновик ждёт внизу, и после перезагрузки тоже
    await dialog.getByRole("button", { name: /^Закрыть/ }).click();
    await page.reload();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(dialog.getByLabel("Серийный номер", { exact: true }).last()).toHaveValue("FREE-2026-0003");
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
