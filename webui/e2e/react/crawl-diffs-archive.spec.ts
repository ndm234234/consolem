import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Расхождения со старой консолью на карточках хранилища и тома, которые нашёл обходчик двух консолей
test.use({ ui: "new" });
const id = (n: number) => `${n}-0000-4000-8000-000000000000`;
const LOCAL = id(50000001);
const BACKUP = id(50000024);
const more = async (page: Page, item: string) => {
  await page.getByRole("main").getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: item }).click();
};

test("хранилище, «Ещё»: поиск устройств с его сервера, новое хранилище того же вида", async ({ page, openApp }) => {
  await openApp(`#node=${BACKUP}&tab=arch`);
  const start = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/discovery"));
  await more(page, "Добавить устройства");
  expect((await start).postDataJSON()).toEqual({ serverId: id(20000001) });
  await page
    .getByRole("dialog", { name: "Добавить устройства" })
    .getByRole("button", { name: /^Закрыть/ })
    .click();
  await more(page, "Создать хранилище");
  await expect(page.getByRole("radio", { name: /Резерв на сбой/ })).toBeChecked();
});

test("копии записей хранилища: источник назван, «Назад» возвращает, «С нуля» берёт шаг с источником", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${LOCAL}&tab=arch`);
  const copy = page.getByRole("main").getByRole("button", { name: "Копировать все записи ночью" });
  await copy.click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await expect(wizard).toContainText("Хранилище-источник: «Хранилище — Офис».");
  await wizard.getByRole("button", { name: "Назад", exact: true }).click();
  await expect(wizard).toBeHidden();
  await expect(page.getByRole("main").getByRole("button", { name: "Копировать все записи ночью" })).toBeVisible();

  await copy.click();
  await wizard.getByRole("radio", { name: /С нуля/ }).check();
  await expect(wizard).toContainText(
    "действие «Забрать записи из другого хранилища · из «Хранилище — Офис» · все камеры источника» добавлено как 1-е",
  );
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await expect(page.getByRole("main")).toContainText(
    "пн в 10:00 → Забрать записи из другого хранилища · из «Хранилище — Офис» · все камеры источника",
  );
});

test("новый том: из раздела в файл — 500 ГБ; мало места — диск и свободное под окном", async ({ page, openApp }) => {
  await openApp(`#node=${id(50000006)}&tab=arch`);
  await page.getByRole("main").getByRole("button", { name: "Том", exact: true }).click();
  const dialog = page.getByRole("dialog");
  // На F: записей нет: «Раздел целиком» открыт
  await dialog.getByLabel("Диск", { exact: true }).selectOption("F:");
  await expect(dialog.getByLabel("Размещение")).toHaveValue("part");
  await dialog.getByLabel("Размещение").selectOption({ label: "Файл в папке" });
  await expect(dialog.getByRole("spinbutton", { name: "Размер файла" })).toHaveValue("500");
  await dialog.getByLabel("Диск", { exact: true }).selectOption({ index: 0 });
  await dialog.getByRole("spinbutton", { name: "Размер файла" }).fill("900");
  await expect(dialog.locator(".dc-sum")).toHaveText("На диске C: свободно только 128 ГБ. Уменьшить размер тома.");
});

test("камеры хранилища: имя открывает вкладку «Архив» камеры; правка дополнительной записи — правка карточки", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${BACKUP}&tab=cams`);
  await page
    .getByRole("main")
    .getByRole("button", { name: /Пишут сюда/ })
    .click();
  await page.getByRole("button", { name: "Убрать хранилище «Резерв на сбой — Офис»: Переговорная" }).click();
  await expect(page.getByText("Перестанет писать в «Резерв на сбой — Офис».")).toBeVisible();
  await expect(page.locator("#cardFoot")).toContainText("Не применено: 1 изменение — «Переговорная»");
  await expect(page.locator("#cardFoot")).not.toContainText("Ещё");

  await openApp(`#node=${LOCAL}&tab=cams`);
  await page.getByRole("main").getByRole("link", { name: "Главный вход" }).click();
  await expect(page.getByRole("region", { name: "Хранилища и запись" })).toBeVisible();
});

test("сетевое хранилище: ссылка на домен открывает «Общие» в той же раскладке дерева, как в старой", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${id(50000009)}&tab=arch`);
  // Раскладку дерева консоль меняет, когда сервер ответил, где стоит хранилище: ссылка берёт ту, что на экране
  await expect(page.getByRole("treeitem", { selected: true })).toContainText("Сетевое хранилище — NAS");
  const note = page.getByRole("main").getByText("Сетевое хранилище домена");
  await note.getByRole("button").click();
  await expect(page.getByRole("main").locator(".tab.on").first()).toHaveText(/Общие/);
});

test("камеры хранилища: отметки строк — общая выборка дерева, как в старой", async ({ page, openApp }) => {
  await openApp(`#node=${LOCAL}&tab=cams`);
  const boxes = page.getByRole("main").locator("table tbody input[type=checkbox]");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await expect(page.locator(".cr-sel")).toHaveText("Выборка (2)");
  await page.locator(".cr-sel").click();
  await expect(boxes.nth(0)).toBeHidden();
});
