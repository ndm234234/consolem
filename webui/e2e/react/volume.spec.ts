import type { Locator, Page } from "@playwright/test";
import { expect, pasted, test } from "../stand.ts";

// Том — ключ шифрования, имя файла, съёмный и закрытый диск, уменьшение, форматирование (B3, F100–F106)
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const OFFICE = id(50000001);
const NORTH = id(50000005);
const LOGISTICS = id(50000006);
const NETWORK = id(50000009);
/** Том H: «Хранилище — Офис»: зашифрован, ключа у сервера нет */
const LOCKED = id(60000005);
/** Том E: «Хранилище — ТЦ «Север»»: файл; сервер ещё подключает его */
const CONNECTING = id(60000018);
/** Том E: «Хранилище — Логистика»: раздел целиком */
const PART = id(60000019);
/** Том F:\\Axxon: «Сервер — Склад», файл */
const FILE = id(60000014);
/** «Сервер — Парковка»: D: — файл .afs и папка с записями, F: — пустой, G: — записи на весь диск */
const PARKING = id(20000007);
const STUDY_KEY = "00112233445566778899aabbccddeeff".repeat(2);

interface Read {
  uid: string;
  properties: Record<string, unknown>;
  status?: { observed?: Record<string, unknown> };
}
const read = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Read;
const volumesOf = async (url: string, uid: string) =>
  ((await (await fetch(`${url}/units?parentId=${uid}&limit=50`)).json()) as { items: Read[] }).items;
const plan = (page: Page, n: number) => page.getByRole("button", { name: `Показать план (${n})` }).click();
const apply = (page: Page, n: number) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: `Применить (${n})` })
    .click();
async function newVolume(page: Page) {
  await page.getByRole("button", { name: "Том", exact: true }).click();
  return page.getByRole("dialog");
}

test("новый том: ключ создаёт сервер, копируется, в плане и уведомлении его нет", async ({ page, openApp, stand }) => {
  await openApp(`#node=${OFFICE}&tab=arch`);
  const dialog = await newVolume(page);
  const add = dialog.getByRole("button", { name: "Добавить в план" });
  await expect(dialog.getByRole("switch", { name: "Шифровать том" })).toBeChecked();
  await expect(add).toBeDisabled();
  await dialog.getByLabel("Ключ шифрования").fill("123");
  await expect(dialog.getByLabel("Ключ шифрования")).toHaveAttribute("aria-invalid", "true");
  await dialog.getByRole("button", { name: "Сгенерировать" }).click();
  await expect(dialog.getByLabel("Ключ шифрования")).toHaveValue(/^[0-9a-f]{64}$/i);
  const key = await dialog.getByLabel("Ключ шифрования").inputValue();
  await expect(dialog.getByText("Сохраните ключ. Сервер его больше не покажет.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Показать ключ" }).click();
  await expect(dialog.getByLabel("Ключ шифрования")).toHaveAttribute("type", "text");
  await dialog.getByRole("button", { name: "Копировать" }).click();
  await expect(page.getByText("Ключ скопирован")).toBeVisible();
  expect(await pasted(page)).toBe(key);
  await add.click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("зашифрован");
  await expect(page.locator("body")).not.toContainText(key);
  const was = (await volumesOf(stand.url, OFFICE)).map((v) => v.uid);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect.poll(async () => (await volumesOf(stand.url, OFFICE)).length).toBe(was.length + 1);
  const made = (await volumesOf(stand.url, OFFICE)).find((v) => !was.includes(v.uid));
  expect(made?.properties["encrypted"]).toBe(true);
  expect(JSON.stringify(made)).not.toContain(key);
});

test("том без ключа: «Нужен ключ» в списке; чужой ключ сервер не берёт, свой — берёт", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${OFFICE}&tab=arch`);
  await expect(page.getByText("Нужен ключ")).toBeVisible();
  await openApp(`#node=${LOCKED}`);
  await expect(page.getByText("Том зашифрован, а ключа у сервера нет.", { exact: false })).toBeVisible();
  const key = page.locator("main").getByLabel("Ключ шифрования");
  await key.fill("ab".repeat(32));
  await plan(page, 1);
  // Причина — в окне плана, щелчок по ней ставит фокус в поле
  const refused = page
    .getByRole("dialog")
    .getByRole("alert")
    .getByRole("button", { name: /Этот ключ не подходит/ });
  await expect(refused).toBeVisible();
  await refused.click();
  await expect(key).toBeFocused();
  await key.fill(STUDY_KEY);
  await plan(page, 1);
  await expect(page.getByRole("dialog")).not.toContainText(STUDY_KEY);
  await apply(page, 1);
  await expect.poll(async () => (await read(stand.url, LOCKED)).status?.observed?.["keyRequired"]).not.toBe(true);
  await expect(page.getByText("Том зашифрован, а ключа у сервера нет.", { exact: false })).toBeHidden();
});

test("диски: съёмный — только файлом, без права записи — закрыт", async ({ page, openApp }) => {
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  const disks = dialog.getByRole("combobox", { name: "Диск" });
  const usb = disks.locator("option", { hasText: "H:" });
  const closed = disks.locator("option", { hasText: "I:" });
  await expect(usb).toContainText("съёмный");
  await expect(closed).toContainText("— сервер не может писать на диск");
  await expect(closed).toBeDisabled();
  await disks.selectOption("H:");
  const mode = dialog.getByRole("combobox", { name: "Размещение" });
  await expect(mode).toHaveValue("file");
  await expect(mode.locator("option", { hasText: "Раздел целиком — не для съёмного диска" })).toBeDisabled();
});

test("имя файла: .afs добавляет консоль; ошибка закрывает «Добавить в план»", async ({ page, openApp, stand }) => {
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  await dialog.getByRole("combobox", { name: "Размещение" }).selectOption("file");
  const file = dialog.getByRole("textbox", { name: "Имя файла" });
  const add = dialog.getByRole("button", { name: "Добавить в план" });
  await expect(file).toHaveValue(/\.afs$/);
  for (const [typed, error] of [
    ["", "Введите имя файла."],
    ["a:b", "В имени файла нельзя использовать"],
    ["a.mkv", "Расширение файла — .afs. Другое расширение сервер не примет."],
  ] as const) {
    await file.fill(typed);
    await expect(dialog.getByText(error, { exact: false })).toBeVisible();
    await expect(add).toBeDisabled();
  }
  await file.fill("Ночь 2");
  await file.blur();
  await expect(file).toHaveValue("Ночь 2.afs");
  const was = (await volumesOf(stand.url, LOGISTICS)).length;
  await add.click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect.poll(async () => (await volumesOf(stand.url, LOGISTICS)).length).toBe(was + 1);
  expect((await volumesOf(stand.url, LOGISTICS)).map((v) => v.properties["file"])).toContain("Ночь 2.afs");
});

test("уменьшение: окно называет том, хранилище и объёмы; сервер подключает том — «Повторить»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CONNECTING}`);
  const size = page.locator("main").getByRole("spinbutton", { name: "Размер файла" });
  await size.fill("3");
  await size.press("Enter");
  // Имя тома идёт за его местом: «Имя, Объём»
  await plan(page, 2);
  await apply(page, 2);
  await expect(page.getByText("Том «E:» хранилища «Хранилище — ТЦ «Север»»: 12 ТБ → 3 ТБ")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Уменьшить" }).click();
  const report = page.getByRole("dialog");
  await expect(report).toContainText("Сервер ещё подключает том. Повторите изменение размера через минуту.");
  await report.getByRole("button", { name: /^Повторить/ }).click();
  await expect.poll(async () => (await read(stand.url, CONNECTING)).properties["sizeBytes"]).toBe(3 * 1024 ** 4);
  // Повтор прошёл — правок в черновике больше нет
  await report.getByRole("button", { name: "Закрыть", exact: true }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("форматирование: кнопка открыта только с флажком", async ({ page, openApp }) => {
  await openApp(`#node=${PART}`);
  await page.getByRole("button", { name: "Форматировать…" }).click();
  const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  const go = ask.getByRole("button", { name: "Форматировать", exact: true });
  await expect(go).toBeDisabled();
  await ask.getByRole("checkbox", { name: "Я понимаю: сервер сотрёт все данные на диске E:" }).check();
  await expect(go).toBeEnabled();
});

test("NAS: протоколы — под томами, у локального хранилища их нет", async ({ page, openApp }) => {
  await openApp(`#node=${NETWORK}&tab=arch`);
  await expect(page.getByText("SMB 2.02–3.1.1, NFSv3, NFSv4, CIFS или iSCSI", { exact: false })).toBeVisible();
  await openApp(`#node=${NORTH}&tab=arch`);
  await expect(page.getByText("Параметры хранилища")).toBeVisible();
  await expect(page.getByText("SMB 2.02–3.1.1", { exact: false })).toHaveCount(0);
});

test("NAS: протоколы называет и мастер нового хранилища", async ({ page, openApp }) => {
  await openApp(`#node=${id(20000001)}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  const protocols = wizard.getByText("SMB 2.02–3.1.1, NFSv3, NFSv4, CIFS или iSCSI", { exact: false });
  await wizard.getByText("Сетевое", { exact: true }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await expect(protocols).toBeVisible();
});

test("имя файла созданного тома: недописанное имя с ошибкой в план не идёт", async ({ page, openApp }) => {
  await openApp(`#node=${CONNECTING}`);
  const file = page.locator("main").getByRole("textbox", { name: "Имя файла" });
  await file.fill("");
  await file.pressSequentially("a.mkv");
  await file.blur();
  await expect(file).toHaveValue("a.mkv");
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
  await file.fill("Ночь");
  await file.press("Enter");
  await expect(file).toHaveValue("Ночь.afs");
  await plan(page, 2);
  await expect(page.getByRole("dialog")).toContainText("Ночь.afs");
  await expect(page.getByRole("dialog")).not.toContainText("a.m.afs");
});

test("файл созданного тома занят другим хранилищем — «Применить» закрыта", async ({ page, openApp, stand }) => {
  // Второе хранилище того же сервера с томом-файлом F:\Foo\x.afs
  const moved = id(60000014);
  const volume = await read(stand.url, moved);
  const owner = (await read(stand.url, id(50000002))) as Read & { parentId: string };
  expect(volume.properties["mode"]).toBe("file");
  await page.route(/\/units\?.*implements=vms\.(archive|volume)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: object[] };
    const more = route.request().url().includes("archive")
      ? { ...owner, uid: "f0000000-0000-4000-8000-000000000001", name: "Чужое" }
      : {
          ...volume,
          uid: "f0000000-0000-4000-8000-000000000002",
          parentId: "f0000000-0000-4000-8000-000000000001",
          properties: { disk: "F:", mode: "file", dir: "F:\\Foo", file: "x.afs", sizeBytes: 1024 ** 3 },
        };
    await route.fulfill({ response, json: { ...body, items: [...body.items, more] } });
  });
  await openApp(`#node=${moved}`);
  const main = page.locator("main");
  const file = main.getByRole("textbox", { name: "Имя файла" });
  await file.fill("x.afs");
  await file.blur();
  await main.getByRole("textbox", { name: "Папка" }).fill("F:\\Foo");
  await expect(main.getByText("Этот файл уже занял том хранилища «Чужое».")).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Этот файл уже занял том хранилища «Чужое».");
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeDisabled();
});

test("повтор прошёл, а у тома есть ещё правка: отказа на карточке больше нет", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CONNECTING}`);
  const main = page.locator("main");
  const size = main.getByRole("spinbutton", { name: "Размер файла" });
  await size.fill("3");
  await size.press("Enter");
  await plan(page, 2);
  await apply(page, 2);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Уменьшить" }).click();
  await expect(dialog).toContainText("Сервер ещё подключает том.");
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).last().click();
  const refusal = main.getByRole("alert").filter({ hasText: "Сервер ещё подключает том." });
  await expect(refusal).toBeVisible();
  await main.getByRole("switch").last().click();
  await page
    .getByRole("button", { name: /^Повторить/ })
    .first()
    .click();
  await expect.poll(async () => (await read(stand.url, CONNECTING)).properties["sizeBytes"]).toBe(3 * 1024 ** 4);
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Показать план (1)" })).toBeVisible();
  await expect(refusal).toHaveCount(0);
});

test("шифрование включили и выключили — правок нет; ключа нет — причина названа", async ({ page, openApp }) => {
  await openApp(`#node=${id(60000002)}`);
  const encrypt = page.locator("main").getByRole("switch", { name: "Шифровать том" });
  await encrypt.click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Ключ шифрования: Для шифрования нужен ключ. Введите свой ключ или сгенерируйте новый.",
  );
  await expect(dialog.getByRole("button", { name: /^Применить/ })).toBeDisabled();
  await dialog.getByRole("button", { name: "Назад" }).click();
  await encrypt.click();
  await expect(page.getByRole("button", { name: /^Показать план/ })).toHaveCount(0);
});

test("ключ пришёл позже правки размера — размер остаётся", async ({ page, openApp }) => {
  let answer = () => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route("**/actions/generateKey*", async (route) => {
    await held;
    await route.continue();
  });
  await openApp(`#node=${OFFICE}&tab=arch`);
  const dialog = await newVolume(page);
  await dialog.getByRole("button", { name: "Сгенерировать" }).click();
  const size = dialog.getByRole("spinbutton").first();
  await size.fill("77");
  // Вне поля видно значение черновика, а не набранное
  await size.blur();
  answer();
  await expect(dialog.getByLabel("Ключ шифрования")).toHaveValue(/^[0-9a-f]{64}$/i);
  await expect(size).toHaveValue("77");
});

/** Права на диски сервера: ответ «Обзора» с корня. */
async function closeDisks(page: Page, before: Promise<void> = Promise.resolve()) {
  await page.route("**/actions/files.list*", async (route) => {
    const asked = route.request().postDataJSON() as { params?: { path?: string } };
    if (asked.params?.path !== "") return route.continue();
    const response = await route.fetch();
    const body = (await response.json()) as { result: { items: { access?: string }[] } };
    for (const disk of body.result.items) disk.access = "read";
    await before;
    await route.fulfill({ response, json: body });
  });
}
test("писать нельзя ни на один диск: список с причинами остаётся", async ({ page, openApp }) => {
  await closeDisks(page);
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  await expect(
    dialog.getByText("На сервере нет диска, на который можно поставить том.", { exact: false }),
  ).toBeVisible();
  const closed = dialog.getByRole("combobox", { name: "Диск" }).locator("option", { hasText: "H:" });
  await expect(closed).toContainText("— сервер не может писать на диск");
  await expect(dialog.getByRole("button", { name: "Добавить в план" })).toBeDisabled();
});

test("диск выбрали раньше ответа о правах: закрытый диск взять нельзя", async ({ page, openApp }) => {
  let answer = () => {};
  await closeDisks(page, new Promise<void>((go) => (answer = go)));
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  const add = dialog.getByRole("button", { name: "Добавить в план" });
  await dialog.getByRole("combobox", { name: "Диск" }).selectOption("H:");
  await dialog.getByRole("spinbutton").first().fill("50");
  await expect(add).toBeEnabled();
  answer();
  await expect(add).toBeDisabled();
  await expect(dialog).toContainText("Выберите другой диск: на этот том поставить нельзя");
});

test("сервер не сообщает размер дисков — том поставить можно", async ({ page, openApp }) => {
  await page.route(/\/units\/20000006-[^/?]*(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { status?: { observed?: { disks?: Record<string, unknown>[] } } };
    for (const disk of body.status?.observed?.disks ?? []) {
      delete disk["sizeBytes"];
      delete disk["freeBytes"];
    }
    await route.fulfill({ response, json: body });
  });
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  await expect(dialog.getByRole("combobox", { name: "Диск" }).locator("option", { hasText: "H:" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Добавить в план" })).toBeEnabled();
});

test("повтор: принятая сервером правка другого объекта остаётся принятой", async ({ page, openApp }) => {
  const units = [id(60000013), id(60000014), PART];
  const item = (index: number, targetId: string | undefined, state: string, more = {}) => ({
    index,
    targetId,
    state,
    code: null,
    ...more,
  });
  const kept = { code: "SERVER_OFFLINE", params: { kept: true } };
  const operation = (uid: string, items: ReturnType<typeof item>[], retryOf: string | null = null) => ({
    id: uid,
    state: "done",
    createdAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    revertOf: null,
    retryOf,
    redoOf: null,
    total: items.length,
    done: items.length,
    ok: items.filter((i) => i.state === "ok").length,
    failed: items.filter((i) => i.state === "fail").length,
    cancelled: 0,
    items,
    single: false,
    revertible: false,
    redoable: false,
  });
  let order: string[] = [];
  await page.route(/\/operations(\?|$)/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    order = (route.request().postDataJSON() as { items: { uid: string }[] }).items.map((i) => i.uid);
    const items = [
      item(0, order[0], "ok"),
      item(1, order[1], "fail", kept),
      item(2, order[2], "fail", { code: "TRY_LATER" }),
    ];
    await route.fulfill({ status: 202, json: operation("op-1", items) });
  });
  await page.route("**/operations/op-1/retry-failed", (route) =>
    route.fulfill({
      status: 202,
      json: operation("op-2", [item(0, order[1], "fail", kept), item(1, order[2], "ok")], "op-1"),
    }),
  );
  for (const uid of units) {
    await openApp(`#node=${uid}`);
    await page
      .locator("main")
      .getByRole("switch", { name: /Только/ })
      .click();
  }
  await page.getByRole("button", { name: "Показать все правки" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Применить/ }).click();
  const accepted = async () => {
    const saved = await page.evaluate("sessionStorage.getItem('consolem.webui.draft')");
    return Object.keys((JSON.parse(String(saved)) as { accepted?: object }).accepted ?? {});
  };
  await expect.poll(accepted).toEqual([order[1]]);
  await dialog.getByRole("button", { name: /^Повторить/ }).click();
  // Записанной правки в черновике больше нет, принятая осталась
  const drafts = "Object.keys(JSON.parse(sessionStorage.getItem('consolem.webui.draft')).drafts ?? {})";
  await expect.poll(() => page.evaluate(drafts)).not.toContain(order[2]);
  expect(await accepted()).toEqual([order[1]]);
});

// И-22: записи удалённого хранилища на диске, который хотят отдать тому целиком
const wholeOption = (dialog: Locator) =>
  dialog.getByRole("combobox", { name: "Размещение" }).locator("option", { hasText: "Раздел целиком" });
/** Где консоль просила сервер искать записи: корень диска — обход всего диска */
function searches(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (!r.url().endsWith("/actions/findVolumes")) return;
    asked.push((r.postDataJSON() as { params: { path?: string } }).params.path ?? "");
  });
  return asked;
}

test("на диске есть записи: «Раздел целиком» закрыт, записи названы и подключаются отсюда же", async ({
  page,
  openApp,
  stand,
}) => {
  const asked = searches(page);
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  await expect(dialog.getByRole("combobox", { name: "Диск" })).toHaveValue("D:");
  await expect(dialog.getByText("На диске D: есть записи", { exact: false })).toBeVisible();
  await expect(
    dialog.getByRole("listitem").filter({ hasText: "прежнее хранилище «Архив 2024», с 20.06.2026 по" }),
  ).toBeVisible();
  await expect(dialog.getByRole("listitem").filter({ hasText: "хранилище «Объектный»" })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Размещение" })).toHaveValue("file");
  await expect(wholeOption(dialog)).toHaveText("Раздел целиком — на диске есть записи");
  await expect(wholeOption(dialog)).toBeDisabled();

  await dialog.getByRole("button", { name: "Подключить том с записями" }).click();
  await expect(dialog.getByRole("radio", { name: /^Том с записями/ })).toBeChecked();
  await expect(dialog.getByRole("textbox", { name: "Папка с записями на сервере" })).toHaveValue("D:\\");
  await expect(dialog.getByRole("radio", { name: /D:\\Axxon\\Архив 2024\.afs/ })).toBeChecked();
  // Весь диск сервер обошёл один раз: кнопка берёт тот же ответ
  expect(asked.filter((path) => path === "D:\\")).toHaveLength(1);
  const was = (await volumesOf(stand.url, LOGISTICS)).map((v) => v.uid);
  await dialog.getByRole("button", { name: "Добавить в план" }).click();
  await plan(page, 1);
  await apply(page, 1);
  await expect.poll(async () => (await volumesOf(stand.url, LOGISTICS)).length).toBe(was.length + 1);
  const made = (await volumesOf(stand.url, LOGISTICS)).find((v) => !was.includes(v.uid));
  expect(made?.properties).toMatchObject({ mode: "file", dir: "D:\\Axxon", file: "Архив 2024.afs", state: "ready" });
  expect(made?.properties["recordsFrom"]).toBeTruthy();
});

test("записи занимают весь диск: новый том нельзя; на пустом диске «Раздел целиком» — как раньше", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  const disks = dialog.getByRole("combobox", { name: "Диск" });
  const add = dialog.getByRole("button", { name: "Добавить в план" });
  await disks.selectOption("G:");
  await expect(dialog.getByRole("listitem").filter({ hasText: "хранилище «Архив 2025»" })).toBeVisible();
  await expect(dialog.getByText("Весь диск — это том с этими записями", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Размещение" })).toHaveCount(0);
  await expect(add).toBeDisabled();

  await disks.selectOption("F:");
  await expect(dialog.getByRole("listitem")).toHaveCount(0);
  // Файл выбирала консоль, а не человек: на пустом диске — снова раздел целиком
  await expect(dialog.getByRole("combobox", { name: "Размещение" })).toHaveValue("part");
  await expect(wholeOption(dialog)).toBeEnabled();
  await expect(add).toBeEnabled();
  await add.click();
  await plan(page, 1);
  await apply(page, 1);
  await expect
    .poll(async () => (await volumesOf(stand.url, LOGISTICS)).map((v) => v.properties))
    .toContainEqual(expect.objectContaining({ disk: "F:", mode: "part", state: "unfmt" }));
});

test("мастер нового хранилища: записи на диске названы, пустой диск — сразу «Раздел целиком»", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${PARKING}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее", exact: true });
  await next.click();
  await wizard.getByRole("combobox", { name: "Тип хранения" }).selectOption({ label: "Блочное" });
  await next.click();
  await expect(wizard.getByText("На диске D: есть записи", { exact: false })).toBeVisible();
  await expect(wholeOption(wizard)).toBeDisabled();
  await wizard.getByRole("combobox", { name: "Диск" }).selectOption("G:");
  await expect(wizard.getByText("Весь диск — том с записями.", { exact: false })).toBeVisible();
  await expect(next).toBeDisabled();
  await wizard.getByRole("button", { name: "Подключить том с записями" }).click();
  await expect(wizard.getByRole("textbox", { name: "Папка с записями на сервере" })).toHaveValue("G:\\");
  await next.click();
  await expect(wizard.locator("dl")).toContainText("G:");
  await expect(wizard.locator("dl")).toContainText("подключ");
});

test("пока сервер ищет записи, раздел целиком в план не идёт; не ответил — консоль говорит об этом", async ({
  page,
  openApp,
}) => {
  let answer = () => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route("**/actions/findVolumes", async (route) => {
    await held;
    await route.fulfill({ status: 503, json: { code: "SERVER_OFFLINE", message: "Сервер без связи" } });
  });
  await openApp(`#node=${LOGISTICS}&tab=arch`);
  const dialog = await newVolume(page);
  const add = dialog.getByRole("button", { name: "Добавить в план" });
  await expect(dialog.getByRole("combobox", { name: "Размещение" })).toHaveValue("part");
  await expect(dialog.getByText("Сервер ищет тома с записями…")).toBeVisible();
  await expect(add).toBeDisabled();
  answer();
  await expect(dialog.getByText("Сервер не ответил, есть ли на диске D: записи.", { exact: false })).toBeVisible();
  await expect(add).toBeEnabled();
});

test("резервное хранилище: о записях на диске спрашивает и оно, хотя само их не подключает", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${PARKING}&tab=disk`);
  await page.getByRole("button", { name: "Создать хранилище…" }).click();
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Далее", exact: true });
  await wizard.getByRole("radio", { name: /^Резерв на сбой/ }).click();
  await next.click();
  await wizard.getByRole("combobox", { name: "Тип хранения" }).selectOption({ label: "Блочное" });
  await next.click();
  await expect(wizard.getByText("На диске D: есть записи", { exact: false })).toBeVisible();
  await expect(wholeOption(wizard)).toBeDisabled();
  await expect(wizard.getByRole("button", { name: "Подключить том с записями" })).toHaveCount(0);
  await expect(wizard.getByText("Их подключает хранилище «Локальное»", { exact: false })).toBeVisible();
});

const REFUSED = "Правку тома нельзя применить: «Раздел целиком» сотрёт записи, которые остались на диске.";

test("созданный том отдают целому диску с записями — план не пускает и с другого объекта", async ({
  page,
  openApp,
  stand,
}) => {
  const asked = searches(page);
  await openApp(`#node=${FILE}`);
  const main = page.locator("main");
  const mode = main.getByRole("combobox", { name: "Размещение" });
  await expect(mode).toHaveValue("file");
  // Том никуда не переносят: диск ради него сервер не обходит
  expect(asked).toEqual([]);
  await mode.selectOption("part");
  await expect(main.getByText("На диске F: есть записи", { exact: false })).toBeVisible();
  await expect(main.getByRole("listitem").filter({ hasText: "хранилище «Архив 2024»" })).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByText(REFUSED, { exact: false })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Карточка тома закрыта, а правка осталась: общий план тоже не пускает
  await page.goto(new URL(`#node=${OFFICE}&tab=arch`, page.url()).href);
  await expect(page.getByRole("button", { name: "Том", exact: true })).toBeVisible();
  await expect(page.getByText(REFUSED, { exact: false })).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Показать все правки" }).click();
  await expect(page.getByText(REFUSED, { exact: false })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await read(stand.url, FILE)).properties["mode"]).toBe("file");
});

test("«Все параметры» тома: раздел целиком на диске с записями план не пускает", async ({ page, openApp }) => {
  await openApp(`#node=${FILE}`);
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await page.locator("main").getByRole("combobox", { name: "Режим" }).selectOption("part");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByText(REFUSED, { exact: false })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("созданный том переносят на диск, который целиком отдан записям, — нельзя ни разделом, ни файлом", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${PART}`);
  const main = page.locator("main");
  await main.getByRole("combobox", { name: "Диск" }).selectOption("G:");
  await expect(main.getByText("перенести другой том сюда нельзя", { exact: false })).toBeVisible();
  await main.getByRole("combobox", { name: "Размещение" }).selectOption("file");
  await expect(main.getByText("перенести другой том сюда нельзя", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(
    page.getByText("Правку тома нельзя применить: весь диск — это том с записями", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("сервер не ответил о записях — план созданного тома говорит, чем это грозит", async ({ page, openApp }) => {
  await page.route("**/actions/findVolumes", (route) =>
    route.fulfill({ status: 503, json: { code: "SERVER_OFFLINE", message: "Сервер без связи" } }),
  );
  await openApp(`#node=${FILE}`);
  await page.locator("main").getByRole("combobox", { name: "Размещение" }).selectOption("part");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(
    page.getByRole("dialog").getByText("Сервер не ответил, есть ли на диске F: записи.", { exact: false }),
  ).toBeVisible();
});

test("форматирование нового раздела называет записи, которые остались на диске", async ({ page, openApp, stand }) => {
  // Открытие страницы сбрасывает стенд: том создаём после него
  await openApp();
  const made = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [
        {
          kind: "volume",
          parentId: LOGISTICS,
          name: "F:",
          properties: { disk: "F:", mode: "part", sizeBytes: 8 * 1024 ** 4 },
        },
      ],
    }),
  });
  const { done, failed } = (await made.json()) as { done: { units: Read[] }[]; failed: unknown[] };
  expect(failed).toEqual([]);
  const uid = done[0]?.units[0]?.uid ?? "";
  // Том создали не этой консолью: сервер находит записи под ним
  await page.route("**/actions/findVolumes", (route) =>
    route.fulfill({
      json: {
        result: {
          items: [
            {
              disk: "F:",
              mode: "file",
              dir: "F:\\Axxon",
              file: "Склад.afs",
              sizeBytes: 1024 ** 4,
              storage: "block",
              recordsFrom: "2026-02-01T00:00:00Z",
              recordsTo: "2026-05-01T00:00:00Z",
              archiveName: "Склад",
              serverName: "SRV",
            },
          ],
        },
      },
    }),
  );
  await page.goto(new URL(`#node=${uid}`, page.url()).href);
  await page.getByRole("button", { name: "Форматировать…" }).click();
  const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await expect(ask.getByText("Форматирование удалит их", { exact: false })).toBeVisible();
  await expect(ask.getByRole("listitem").filter({ hasText: "хранилище «Склад»" })).toBeVisible();
});
