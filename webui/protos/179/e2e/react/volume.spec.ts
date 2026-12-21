import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Прототип 179: том — ключ шифрования, имя файла, съёмный и закрытый диск, уменьшение, форматирование (B3, F100–F106)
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

test("новый том: ключ создаёт сервер, копируется, в плане и уведомлении его нет", async ({
  page,
  openApp,
  stand,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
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
  expect(await page.evaluate("navigator.clipboard.readText()")).toBe(key);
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
