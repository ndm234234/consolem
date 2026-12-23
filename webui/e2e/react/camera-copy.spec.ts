import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
// «Главный вход»: надписи на кадре, детекторы, модель DS-2CD2143G2
const CAMERA = "30000013-0000-4000-8000-000000000000";

test("камера: «Применить к другим…» — выбор, план, применение", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Далее" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /Надписи на кадре/ }).check();
  await dialog.getByRole("checkbox", { name: /^Видео/ }).check();

  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog.getByRole("button", { name: "Показать план (0)" })).toBeDisabled();

  // Другая модель видео не получит
  await dialog.getByPlaceholder("Имя, IP, модель, сервер…").fill("Ворота №1");
  await expect(dialog.getByText("Ничего не найдено")).toBeVisible();
  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  await expect(dialog.getByText("не получит: видео")).toBeVisible();
  await dialog.getByRole("checkbox", { name: /Ворота №1/ }).check();

  await dialog.getByRole("button", { name: "Показать план (1)" }).click();
  await expect(dialog.getByRole("row", { name: /^1 Надписи на кадре: 1 1 / })).toBeVisible();
  await expect(dialog.getByText("1 объект не получит: видео — Ворота №1")).toBeVisible();
  await dialog.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .* · 1/)).toBeVisible();
  const read = async () =>
    (
      (await (await fetch(`${stand.url}/units/30000121-0000-4000-8000-000000000000`)).json()) as {
        properties: Record<string, unknown>;
      }
    ).properties["overlayTexts"];
  expect(await read()).toMatchObject([{ text: "Главный вход" }]);
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect.poll(read).toBeUndefined();
});

// «Запасной вход» забирает записи со встроенного хранилища. У «Главного входа» оно есть, у «Переговорной» — нет
const REPLICA = "30000041-0000-4000-8000-000000000000";
const NO_EDGE = "30000043-0000-4000-8000-000000000000";

test("«Применить к другим…»: «Репликация» — камере без встроенного хранилища запись не копируют", async ({
  page,
  openApp,
  stand,
}) => {
  const read = async (uid: string) =>
    (await (await fetch(`${stand.url}/units/${uid}`)).json()) as {
      properties: Record<string, unknown>;
      folders: string[];
    };
  await openApp(`#node=${REPLICA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  const find = dialog.getByPlaceholder("Имя, IP, модель, сервер…");
  const row = (name: string) => dialog.locator(".cp-row", { hasText: name });
  await dialog.getByRole("checkbox", { name: /^Настройки записи/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();

  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  // Кроме записи, ничего не копируем: такой камеры в списке нет. Камеры регистратора с хранилищем — есть
  await find.fill("Камера NVR 9");
  await expect(row("Камера NVR 9")).toBeVisible();
  await find.fill("Переговорная");
  await expect(dialog.getByText("Ничего не найдено")).toBeVisible();
  await dialog.getByRole("button", { name: /Что копировать$/ }).click();
  await dialog.getByRole("checkbox", { name: /^Расположение/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();

  await find.fill("Переговорная");
  await expect(row("Переговорная")).toContainText("не получит: запись (нет встроенного хранилища)");
  // Причина видна целиком, не обрезана
  const cut = `(() => { const x = document.querySelector(".cp-note"); return x.scrollWidth - x.clientWidth; })()`;
  expect(await page.evaluate(cut)).toBe(0);
  await row("Переговорная").getByRole("checkbox").check();
  await find.fill("Главный вход");
  await expect(row("Главный вход").first()).not.toContainText("не получит");
  await row("Главный вход").first().getByRole("checkbox").check();

  await dialog.getByRole("button", { name: "Показать план (2)" }).click();
  await expect(dialog.getByRole("row", { name: /Режим записи «Репликация» 1 / })).toBeVisible();
  await expect(
    dialog.getByText("1 объект не получит: запись (нет встроенного хранилища) — Переговорная"),
  ).toBeVisible();
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText(/^Применено: /)).toBeVisible();
  // Отчёт называет и то, что камера не получила
  await page.getByRole("button", { name: /Отчёт/ }).first().click();
  const report = page.getByRole("dialog", { name: /^Отчёт · .* пропущено 1/ });
  await expect(
    report.getByRole("row", { name: /Переговорная.*Настройки записи.*запись \(нет встроенного хранилища\)/ }),
  ).toBeVisible();
  expect((await read(CAMERA)).properties).toMatchObject({ recordMode: "replica" });
  const skipped = await read(NO_EDGE);
  expect(skipped.properties).toMatchObject({ recordMode: "always" });
  // Остальное отмеченное камера получила
  expect(skipped.folders).toEqual(expect.arrayContaining((await read(REPLICA)).folders));
});

test("«Применить к другим…»: «Репликация» снимает прежний источник, который сервер хранит при другом режиме", async ({
  page,
  openApp,
  stand,
}) => {
  const url = `${stand.url}/units/${CAMERA}`;
  const read = async () =>
    (await (await fetch(url)).json()) as { version: string; properties: Record<string, unknown> };
  const set = async (properties: Record<string, unknown>) => {
    const answer = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${(await read()).version}"` },
      body: JSON.stringify({ properties }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  };
  // «Сетевое хранилище — NAS»
  const nas = "50000009-0000-4000-8000-000000000000";
  await set({
    extraArchives: [{ archiveId: nas, recordMode: "always" }],
    recordMode: "replica",
    replicaFrom: nas,
    replicaOnDemand: true,
  });
  await set({ recordMode: "always" });
  await openApp(`#node=${REPLICA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Настройки записи/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  await dialog.getByPlaceholder("Имя, IP, модель, сервер…").fill("Главный вход");
  await dialog.locator(".cp-row", { hasText: "Главный вход" }).first().getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Показать план (1)" }).click();
  await dialog.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: /)).toBeVisible();
  const { properties } = await read();
  expect(properties["recordMode"]).toBe("replica");
  expect(properties["replicaFrom"] ?? null).toBeNull();
  expect(properties["replicaOnDemand"] ?? false).toBe(false);
});

test("отчёт операции: отказ «неоткуда забирать записи» — словами", async ({ page, openApp }) => {
  // Консоль прочитала, что встроенное хранилище есть, а на сервере его уже нет: отказывает сам сервер
  await page.route(/\/units\?.*vms\.edge/, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { items: { parentId: string }[] };
    const items = body.items.map((x, i) => (i ? x : { ...x, parentId: NO_EDGE }));
    await route.fulfill({ response: answer, json: { ...body, items } });
  });
  await openApp(`#node=${REPLICA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Настройки записи/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  await dialog.getByPlaceholder("Имя, IP, модель, сервер…").fill("Переговорная");
  await dialog.getByRole("checkbox", { name: /Переговорная/ }).check();
  await dialog.getByRole("button", { name: "Показать план (1)" }).click();
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  const report = page.getByRole("dialog", { name: /^Отчёт · .* не удалось 1/ });
  await expect(report.getByText(/^камере неоткуда забирать записи: у неё нет встроенного хранилища/)).toBeVisible();
  await expect(page.getByText("VALIDATION_FAILED")).toHaveCount(0);
});

test("камера: «Применить к другим…» — детекторы, строки подряд с Shift", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Детектор 10/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  const rows = dialog.locator(".cp-row").getByRole("checkbox");
  await expect(rows.nth(1)).toBeVisible();
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ["Shift"] });
  await expect(dialog.getByRole("button", { name: "Показать план (2)" })).toBeVisible();
  // То же с клавиатуры: снять обе и снова выбрать
  await rows.nth(0).press("Shift+Space");
  await expect(rows.nth(1)).not.toBeChecked();
  await rows.nth(1).press("Shift+Space");
  await expect(rows.nth(0)).toBeChecked();
  // И щелчком по имени строки
  const names = dialog.locator(".cp-row .cp-name");
  await names.nth(0).click({ modifiers: ["Shift"] });
  await expect(rows.nth(1)).not.toBeChecked();
  await names.nth(1).click({ modifiers: ["Shift"] });
  await expect(rows.nth(0)).toBeChecked();
  await dialog.getByRole("button", { name: "Показать план (2)" }).click();
  await expect(dialog.getByText(/^Детектор «/).first()).toBeVisible();
  await dialog.getByRole("button", { name: /Применить/ }).click();
  await expect(page.getByText(/^Применено: .* · 2/)).toBeVisible();
});

test("оповещатель: «Применить к другим…» — таким же объектам", async ({ page, openApp }) => {
  await openApp("#node=30000002-0000-4000-8000-000000000000");
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^SMTP/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("checkbox", { name: /Email — дежурная смена/ }).check();
  await dialog.getByRole("button", { name: "Показать план (1)" }).click();
  await dialog.getByRole("button", { name: "Применить (4)" }).click();
  await expect(page.getByText(/^Применено: .* · 4/)).toBeVisible();
});

test("камера: «Применить к другим…» — отбор по серверу и папке", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Надписи на кадре/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  // Сразу — камеры той же модели
  await expect(
    dialog.getByText(/^Показаны камеры той же модели \(Hikvision DS-2CD2143G2\): \d+ из \d+$/),
  ).toBeVisible();
  await dialog.getByRole("button", { name: /^Фильтр списка/ }).click();
  await expect(dialog.getByRole("button", { name: /^Hikvision DS-2CD2143G2/ })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: /^все/ }).click();
  const all = await dialog.locator(".cp-row").count();
  await dialog.locator(".bk-facet", { hasText: "папки" }).locator(".bk-chip").first().click();
  await expect(dialog.getByText(/^Показано/)).toBeVisible();
  expect(await dialog.locator(".cp-row").count()).toBeLessThan(all);
});

test("«Применить к другим…» по шагам: выбор и поиск на месте, Esc не закрывает окно", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  const step = (name: RegExp) => dialog.getByRole("button", { name });
  await expect(step(/Кому$/)).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /^Надписи на кадре/ }).check();
  await step(/Кому$/).click();
  await expect(dialog.getByText("Копируем: Надписи на кадре")).toBeVisible();
  await expect(dialog.getByText("Отметить, кому копировать")).toBeVisible();
  await dialog.getByRole("button", { name: "Сбросить фильтр" }).click();
  const search = dialog.getByPlaceholder("Имя, IP, модель, сервер…");
  await search.fill("Ворота №1");
  await dialog.getByRole("checkbox", { name: /Ворота №1/ }).check();

  // План — шаг того же окна; с него возвращаются к любому шагу
  await step(/План$/).click();
  await expect(dialog.getByRole("button", { name: "Применить (1)" })).toBeVisible();
  await dialog.getByRole("button", { name: "Назад" }).click();
  await expect(search).toHaveValue("Ворота №1");
  await expect(dialog.getByRole("checkbox", { name: /Ворота №1/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Изменить" }).click();
  await expect(dialog.getByRole("checkbox", { name: /^Надписи на кадре/ })).toBeChecked();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  // Копировать нечего — дальше нельзя
  await dialog.getByRole("checkbox", { name: /^Надписи на кадре/ }).uncheck();
  await expect(step(/Кому$/)).toBeDisabled();
  await expect(step(/План$/)).toBeDisabled();
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
});

test("«Применить к другим…»: фильтр по модели не включается, когда он никого не скрывает", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = page.getByRole("dialog");
  // Видео получит только та же модель: в списке и так только она
  await dialog.getByRole("checkbox", { name: /^Видео/ }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog.locator(".cp-row").first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Фильтр списка", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Сбросить фильтр" })).toHaveCount(0);
});

test("«Периферия»: поиск ничего не нашёл — таблица говорит об этом", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=io`);
  const main = page.getByRole("main");
  await main.getByPlaceholder("Найти объект").fill("нет такого");
  await expect(main.getByText("Ничего не найдено")).toBeVisible();
});

test("замок и динамик: «Применить к другим…» — отбор по модели, серверу и домену", async ({ page, openApp, stand }) => {
  const dialog = page.getByRole("dialog");
  const list = dialog.locator(".cp-row");
  const whom = async (uid: string) => {
    await openApp(`#node=${uid}`);
    await page.getByRole("button", { name: "Применить к другим…" }).click();
    await dialog.getByRole("checkbox", { name: /^Включено/ }).check();
    await dialog.getByRole("button", { name: "Далее" }).click();
  };
  const chip = (facet: string, value: string) =>
    dialog.locator(".bk-facet", { hasText: facet }).getByRole("button", { name: new RegExp(`^${value} \\d+$`) });
  const total = async (kind: string) =>
    ((await (await fetch(`${stand.url}/units?kind=${kind}&limit=1000`)).json()) as { items: unknown[] }).items.length;

  // «Замок 0» стоит на эмуляторе СКУД: сначала — замки на устройствах той же модели
  await whom("30000087-0000-4000-8000-000000000000");
  await expect(
    dialog.getByText(/^Показаны объекты на устройствах той же модели \(ACFA Emulator\): 11 из 15$/),
  ).toBeVisible();
  await expect(list).toHaveCount(11);
  await dialog.getByRole("button", { name: /^Фильтр списка/ }).click();
  await dialog.getByRole("button", { name: /^все/ }).click();
  await expect(list).toHaveCount((await total("acfa_lock")) - 1);
  await chip("домены", "Домен 2").click();
  await expect(list).toHaveText([/^\s*Замок домофона/]);
  await chip("домены", "Домен 2").click();
  await chip("модели", "MQTT Broker").click();
  await expect(list).toHaveText([/^\s*Замок ворот склада/]);

  // Модели у динамиков разные: сначала — динамики того же сервера
  await whom("30000028-0000-4000-8000-000000000000");
  await dialog.getByRole("button", { name: /^Фильтр списка/ }).click();
  await expect(chip("серверы", "Центр/Сервер — Офис")).toHaveAttribute("aria-pressed", "true");
  await expect(list).toHaveText([/^\s*Динамик\s*SIP-устройство/]);
  await chip("серверы", "Центр/Сервер — Цех").click();
  await expect(list).toHaveText([/^\s*Динамик сервера/]);
});
