import type { Locator, Page } from "@playwright/test";
import { clickApply, countdownUntil, expect, test } from "../stand.ts";

// Перенос папки ждёт в плане: дерево, путь и карточка показывают новое место, сервер — прежнее.
test.use({ ui: "new", viewport: { width: 1440, height: 2400 } });

const uid = (head: string) => `${head}-0000-4000-8000-000000000000`;
const ENTRY = uid("40000021");
const NIGHT = uid("40000022");
const HANGAR = uid("40000018");
const OTHER_SITES = uid("40000017");
const PARKING = uid("40000019");
const WAREHOUSE = uid("40000032");
const MAIN_WAREHOUSE = uid("40000033");
const GATE = uid("30000121");
const OFFICE = uid("40000001");
const ROOMS = uid("40000004");
const LOBBY = uid("40000003");
const SHOP = uid("40000006");

// Что бы сценарий ни делал, запрос с неверными данными консоль не шлёт
const refused: string[] = [];
test.beforeEach(({ page }) => {
  refused.length = 0;
  page.on("response", (r) => {
    if (r.status() === 422) refused.push(`${r.request().method()} ${r.url()} ${r.request().postData() ?? ""}`);
  });
});
test.afterEach(() => expect(refused, "сервер не принял запрос").toEqual([]));

const row = (page: Page, name: string, level?: number) =>
  page
    .getByRole("tree")
    .getByRole("treeitem", { ...(level && { level }) })
    .filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) })
    .first();
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
/** «Переместить папку…» в меню строки */
async function move(page: Page, what: Locator, to: string) {
  await what.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переместить папку…" }).click();
  await page.getByRole("dialog").getByText(to, { exact: true }).click();
}
async function apply(page: Page) {
  await plan(page).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
}
const parentOf = async (url: string, id: string) =>
  ((await (await fetch(`${url}/units/${id}`)).json()) as { parentId: string | null }).parentId;
const posts = (page: Page) => {
  const seen: { items: unknown[] }[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().split("?")[0]?.endsWith("/operations"))
      seen.push(r.postDataJSON() as { items: unknown[] });
  });
  return seen;
};

test("папка в плане: путь, карточка папки-цели и её содержимое — по новому месту", async ({ page, openApp, stand }) => {
  await openApp(`#node=${NIGHT}&tab=gen`);
  await move(page, row(page, "Ночной обход"), "Прочие площадки");
  const path = page.getByRole("navigation").filter({ hasText: "Ночной обход" }).first();
  await expect(path).toContainText("Прочие площадки");
  await expect(page.getByText("Место папки")).toBeVisible();

  await row(page, "Прочие площадки").click();
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: "Ночной обход" }).or(main.getByText("Ночной обход")).first(),
  ).toBeVisible();
  expect(await parentOf(stand.url, NIGHT)).toBeNull();

  // Крестик у правки папки возвращает её на место
  await row(page, "Ночной обход").click();
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(row(page, "Ночной обход", 2)).toBeVisible();
  await expect(plan(page)).toHaveCount(0);
});

test("папку переименовали и перенесли: одна операция, имя и место — разные шаги", async ({ page, openApp, stand }) => {
  const sent = posts(page);
  await openApp(`#node=${NIGHT}&tab=gen`);
  await row(page, "Ночной обход").click();
  await page.keyboard.press("F2");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Обход ночью");
  await page.keyboard.press("Enter");
  await move(page, row(page, "Обход ночью"), "Прочие площадки");
  await apply(page);
  expect(await parentOf(stand.url, NIGHT)).toBe(OTHER_SITES);
  const steps = sent.flatMap((s) => s.items);
  expect(steps).toContainEqual({ uid: NIGHT, move: OTHER_SITES });
  await expect(row(page, "Обход ночью", 3)).toBeVisible();
});

test("после «Применить» папка не прыгает на старое место", async ({ page, openApp }) => {
  await openApp(`#node=${NIGHT}&tab=gen`);
  await move(page, row(page, "Ночной обход"), "Прочие площадки");
  await expect(row(page, "Ночной обход", 3)).toBeVisible();
  // Уровни строки в каждом кадре: код страницы — строкой, у сценариев нет типов браузера
  await page.evaluate(`{
    const seen = (window.seen = new Set());
    const look = () => {
      const own = [...document.querySelectorAll("[role=treeitem]")].filter(
        (n) => n.querySelector(".nm")?.textContent === "Ночной обход",
      );
      seen.add(own.map((n) => n.getAttribute("aria-level")).join());
      const path = [...document.querySelectorAll("nav")].find((n) => n.textContent.includes("Ночной обход"));
      if (path) seen.add(path.textContent.includes("Прочие площадки") ? "путь новый" : "путь прежний");
      requestAnimationFrame(look);
    };
    look();
  }`);
  // Путь консоль перечитывает медленно: прежнего она всё равно показать не должна
  await page.route("**/tree/paths**", async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await apply(page);
  await expect(row(page, "Ночной обход", 3)).not.toContainText("не применено");
  await page.waitForTimeout(500);
  expect(await page.evaluate("[...window.seen].sort()"), "уровни строки и путь по кадрам").toEqual(["3", "путь новый"]);
});

test("на сервере папка-цель ещё внутри переносимой: консоль просит сначала применить план", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${HANGAR}&tab=gen`);
  await move(page, row(page, "Ангар"), "В корень домена «Домен 1»");
  await expect(row(page, "Ангар", 2)).toBeVisible();
  // «Прочие площадки» → «Ангар»: вырезать и вставить
  await row(page, "Прочие площадки").click();
  await page.keyboard.press("ControlOrMeta+x");
  await expect(page.getByText(/^Вырезано/)).toBeVisible();
  await row(page, "Ангар").click();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(
    page.getByText(
      "Сначала нажать «Показать план» и применить план. На сервере эта папка ещё лежит внутри той, которую вы переносите",
    ),
  ).toBeVisible();
  await apply(page);
  await expect(row(page, "Ангар", 2)).not.toContainText("не применено");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(row(page, "Прочие площадки", 3)).toBeVisible();
  await apply(page);
  expect(await parentOf(stand.url, HANGAR)).toBeNull();
  expect(await parentOf(stand.url, OTHER_SITES)).toBe(HANGAR);
});

test("папку-цель удалили: перенос снят, папка стоит на прежнем месте", async ({ page, openApp, stand }) => {
  await openApp(`#node=${NIGHT}&tab=gen`);
  await move(page, row(page, "Ночной обход"), "Входные группы");
  await expect(row(page, "Ночной обход", 3)).toBeVisible();
  const answer = await fetch(`${stand.url}/units/${ENTRY}`, {
    method: "DELETE",
    headers: { "If-Match": '"1"' },
  });
  expect(answer.ok).toBe(true);
  await expect(row(page, "Ночной обход", 2)).toBeVisible();
  await plan(page).click();
  await expect(
    page.getByText(
      "Консоль убрала из плана перенос папки «Ночной обход». На сервере больше нет папки, в которую вы её переносили",
    ),
  ).toBeVisible();
  await expect(plan(page)).toHaveCount(0);
  expect(await parentOf(stand.url, NIGHT)).toBeNull();
});

test("срез «Камеры»: папка с камерами видна внутри пустой, куда её переносят", async ({ page, openApp }) => {
  await openApp(`#node=${NIGHT}&tab=gen`);
  await move(page, row(page, "Ночной обход"), "Прочие площадки / Парковка");
  await page
    .getByRole("button", { name: /^Камеры/ })
    .first()
    .click();
  await expect(row(page, "Парковка")).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, "Ночной обход", 4)).toBeVisible();
});

test("подпапку вынесли в плане: её прежнюю папку до «Применить» не удалить", async ({ page, openApp, stand }) => {
  await openApp(`#node=${HANGAR}&tab=gen`);
  await move(page, row(page, "Ангар"), "В корень домена «Домен 1»");
  await expect(row(page, "Ангар", 2)).toBeVisible();
  const remove = async () => {
    await row(page, "Прочие площадки").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  };
  await remove();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Консоль ничего не удалила. В плане ждёт перенос папки «Ангар»");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Закрыть" }).last().click();
  expect((await fetch(`${stand.url}/units/${OTHER_SITES}`)).ok).toBe(true);

  await row(page, "Ангар").click();
  await apply(page);
  await expect(row(page, "Ангар", 2)).not.toContainText("не применено");
  await remove();
  // «Ангар» вынесли, внутри осталась одна «Парковка»
  await expect(dialog).toContainText("Консоль удалит папку «Прочие площадки» и 1 папку внутри неё: «Парковка».");
});

test("окно удаления папки называет вложенные и просит их общее число", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${HANGAR}&tab=gen`);
  await row(page, "Прочие площадки").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Консоль удалит папку «Прочие площадки» и 2 папки внутри неё: «Ангар», «Парковка».",
  );
  await expect(dialog).toContainText("Устройства останутся в системе (");
  const remove = dialog.getByRole("button", { name: "Удалить" });
  await dialog.getByRole("textbox").fill("1");
  await expect(remove).toBeDisabled();
  await dialog.getByRole("textbox").fill("3");
  await remove.click();
  await countdownUntil(page, page.getByText("«Прочие площадки» — удалено"));
  for (const id of [OTHER_SITES, HANGAR, PARKING]) expect((await fetch(`${stand.url}/units/${id}`)).status).toBe(404);
});

test("отметили папки: окно называет их и вложенные, число — вместе с вложенными", async ({ page, openApp }) => {
  await openApp(`#node=${OTHER_SITES}`);
  const mark = (name: string) => row(page, name).getByRole("checkbox").click();
  await mark("Инвентаризация");
  await mark("Прочие площадки");
  const dialog = page.getByRole("dialog");
  const FOLDERS = ["папок: 2 («Инвентаризация», «Прочие площадки»)", "папок внутри них: 2 («Ангар», «Парковка»)"];
  // Вместе с камерами: останутся только неотмеченные
  await page.getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить… (37)" }).click();
  for (const text of FOLDERS) await expect(dialog).toContainText(text);
  await expect(dialog).toContainText("неотмеченные устройства из этих папок останутся в системе");
  // Камер 35, папок 2 и ещё 2 внутри них
  await expect(dialog).toContainText("ввести число удаляемых объектов: 39");
  await dialog.getByRole("button", { name: "Отменить" }).click();
  // Только папки
  await page.getByRole("button", { name: /^Папки 2$/ }).click();
  await page.getByRole("button", { name: "Удалить… (2)" }).click();
  await expect(dialog).toContainText("4 объекта");
  for (const text of FOLDERS) await expect(dialog).toContainText(text);
  await expect(dialog.getByRole("listitem").filter({ hasText: /^устройства из этих папок останутся/ })).toBeVisible();
  await dialog.getByRole("textbox").fill("2");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("4");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toBeEnabled();
});

test("удаляют папку с многими вложенными: 10 имён и «и ещё», правки вложенных пропадают вместе с ними", async ({
  page,
  openApp,
}) => {
  await page.clock.install();
  await openApp(`#node=${SHOP}&tab=gen`);
  await row(page, "Цех").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переименовать" }).click();
  await expect(page.getByRole("treeitem").getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Цех 1");
  await page.keyboard.press("Enter");
  await expect(plan(page)).toBeVisible();
  await row(page, "Офис на Тверской").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(/и 15 папок внутри неё: («[^»]+», ){9}«[^»]+» и ещё 5\./);
  await expect(dialog).toContainText("Неприменённые правки пропадут: 1");
  await dialog.getByRole("textbox").fill("16");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await countdownUntil(page, page.getByText("«Офис на Тверской» — удалено"));
  await expect(plan(page)).toHaveCount(0);
});

test("отметили папку и папку глубже в ней: сервер получает одну внешнюю, отказа нет", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp(`#node=${LOBBY}&tab=gen`);
  // Между ними — «Главное здание», его не отмечали
  await row(page, "Входная группа").getByRole("checkbox").click();
  await row(page, "Офис на Тверской").getByRole("checkbox").click();
  await page.getByRole("button", { name: /^Папки 2$/ }).click();
  await page.getByRole("button", { name: "Удалить… (2)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Консоль удалит папку «Офис на Тверской» и 15 папок внутри неё");
  const sent: string[][] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname.endsWith("/objects/delete"))
      sent.push((r.postDataJSON() as { items: { id: string }[] }).items.map((x) => x.id));
  });
  await dialog.getByRole("textbox").fill("16");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await countdownUntil(page, page.getByText("«Офис на Тверской» — удалено"));
  expect(sent).toEqual([[OFFICE]]);
  await expect(page.getByText(/Не удалено/)).toHaveCount(0);
  expect((await fetch(`${stand.url}/units/${LOBBY}`)).status).toBe(404);
});

test("список папок не прочитан: удалить папку нельзя, окно называет причину", async ({ page, openApp }) => {
  await openApp(`#node=${HANGAR}&tab=gen`);
  // Прежний список папок консоль уже знает, но он мог устареть
  await expect(row(page, "Прочие площадки")).toBeVisible();
  await page.route(/\/units\?.*implements=core\.folder/, (route) => route.abort());
  await row(page, "Прочие площадки").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Удаление");
  await expect(dialog.getByRole("button", { name: "Удалить" })).toHaveCount(0);
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(row(page, "Прочие площадки")).toBeVisible();
});

test("отметка папок в таблице: сервер принимает список наблюдения", async ({ page, openApp }) => {
  await openApp(`#node=${OTHER_SITES}`);
  const boxes = page.getByRole("main").getByRole("table").getByRole("checkbox");
  await expect(boxes).toHaveCount(3);
  await boxes.nth(1).click();
  await boxes.nth(2).click();
  await expect(boxes.nth(1)).toBeChecked();
  await expect(boxes.nth(2)).toBeChecked();
  // Список наблюдения уходит следом за отметкой, с паузой 200 мс. Отказ сервера назовёт afterEach
  await page.waitForTimeout(700);
});

test("подпапку вынесли, пока шёл отсчёт удаления: сервер ничего не удалил, отчёт говорит почему", async ({
  page,
  openApp,
  stand,
}) => {
  await page.clock.install();
  await openApp(`#node=${HANGAR}&tab=gen`);
  await row(page, "Прочие площадки").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("3");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await expect(dialog).toHaveCount(0);
  await move(page, row(page, "Ангар"), "В корень домена «Домен 1»");
  await expect(row(page, "Ангар", 2)).toBeVisible();
  await countdownUntil(page, page.getByText(/Вместе с этой папкой сервер удалил бы и папку/).first());
  for (const id of [OTHER_SITES, HANGAR]) expect((await fetch(`${stand.url}/units/${id}`)).ok).toBe(true);
  // Отчёт закрыли — перенос по-прежнему ждёт
  await page.keyboard.press("Escape");
  await expect(row(page, "Ангар", 2)).toContainText("не применено");
  // Сервер ничего не удалил — открытая папка осталась на экране
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toHaveText(/Ангар$/);
});

test("поиск ставит папку и её камеры туда, где они по плану", async ({ page, openApp, stand }) => {
  const answer = await fetch(`${stand.url}/units?folderId=${NIGHT}&kind=camera&limit=1`);
  const [camera] = ((await answer.json()) as { items: { name: string }[] }).items;
  await openApp(`#node=${NIGHT}&tab=gen`);
  await move(page, row(page, "Ночной обход"), "Прочие площадки");
  await expect(row(page, "Ночной обход", 3)).toBeVisible();
  const find = page.getByRole("combobox", { name: "Поиск", exact: true });
  await find.fill("Ночной обход");
  await expect(page.getByRole("option", { name: /Прочие площадки \/ Ночной обход/ })).toBeVisible();
  // Камеру ищет само дерево
  await find.fill(camera?.name ?? "");
  await expect(row(page, "Складской комплекс"), "дерево сужено").toHaveCount(0);
  await expect(row(page, "Прочие площадки", 2)).toBeVisible();
  await expect(row(page, "Ночной обход", 3)).toBeVisible();
});

test("срез «Детекторы»: список папки-цели берёт и детекторы папки, которую в неё перенесли", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${NIGHT}&tab=gen`);
  await move(page, row(page, "Ночной обход"), "Прочие площадки");
  await row(page, "Прочие площадки").click();
  await page
    .locator("#aside")
    .getByRole("button", { name: /^Детекторы/ })
    .click();
  await expect(page.getByRole("main").locator(".flt-sum")).toContainText("Прочие площадки");
  await expect(page.locator("tr.dl-r:not(.dl-sr)").first()).toBeVisible();
});

test("крестик в плане и «Очистить план» возвращают папку на место", async ({ page, openApp, stand }) => {
  const sent = posts(page);
  await openApp(`#node=${NIGHT}&tab=gen`);
  for (const back of [/^Убрать из плана/, "Очистить план"]) {
    await move(page, row(page, "Ночной обход"), "Прочие площадки");
    await expect(row(page, "Ночной обход", 3)).toBeVisible();
    await plan(page).click();
    await page.getByRole("dialog").getByRole("button", { name: back }).click();
    await expect(row(page, "Ночной обход", 2)).toBeVisible();
    await expect(plan(page)).toHaveCount(0);
  }
  expect(sent).toEqual([]);
  expect(await parentOf(stand.url, NIGHT)).toBeNull();
});

test("снова поставленная галочка папки не берёт камеры, которые план из неё вынес", async ({ page, openApp }) => {
  await openApp(`#node=${HANGAR}&tab=gen`);
  const box = row(page, "Прочие площадки").getByRole("checkbox");
  const marked = page.getByRole("toolbar", { name: "Отмеченные объекты" });
  const count = async () => Number(/Отмечено (\d+)/.exec((await marked.textContent()) ?? "")?.[1]);
  // Вторая отмеченная папка держит выборку, когда у первой галочку сняли
  await row(page, "Складской комплекс").getByRole("checkbox").click();
  // Пока консоль читает папку, числа ещё нет
  await expect.poll(count).toBeGreaterThan(0);
  const other = await count();
  await box.click();
  await expect.poll(count).toBeGreaterThan(other);
  const before = await count();
  await box.click();
  await expect.poll(count).toBe(other);
  await move(page, row(page, "Ангар"), "В корень домена «Домен 1»");
  await expect(row(page, "Ангар", 2)).toBeVisible();
  await box.click();
  await expect.poll(count).toBeGreaterThan(other);
  expect(await count(), "отмечены только оставшиеся в папке").toBeLessThan(before);
});

/** Удалить папку через меню её строки; отсчёт ещё идёт */
async function removeFolder(page: Page, name: string, count: number) {
  await row(page, name).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill(String(count));
  await dialog.getByRole("button", { name: "Удалить" }).click();
}

test("удалили папку верхнего уровня: открывается её домен, а не первый", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp(`#node=${WAREHOUSE}`);
  await removeFolder(page, "Складской комплекс", 7);
  await countdownUntil(page, page.getByText("«Складской комплекс» — удалено"));
  await expect(page.getByRole("heading", { level: 1, name: "Домен 2" })).toBeVisible();
});

test("удалили папку внутри другой: открывается та, где она лежала", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp(`#node=${HANGAR}`);
  await removeFolder(page, "Ангар", 1);
  await countdownUntil(page, page.getByText("«Ангар» — удалено"));
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toHaveText(/Прочие площадки$/);
});

test("за время отсчёта открыли папку внутри удаляемой: потом открывается домен внешней", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp(`#node=${MAIN_WAREHOUSE}`);
  await removeFolder(page, "Складской комплекс", 7);
  await row(page, "Основной склад").click();
  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await expect(path).toContainText("Основной склад");
  await countdownUntil(page, page.getByText("«Складской комплекс» — удалено"));
  await expect(page.getByRole("heading", { level: 1, name: "Домен 2" })).toBeVisible();
});

test("удалили камеру без сервера: открывается её домен", async ({ page, openApp }) => {
  await page.clock.install();
  await openApp(`#node=${GATE}&tab=gen`);
  await page.locator("main").getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Удалить", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("1");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await countdownUntil(page, page.getByText("«Ворота №1» — удалено"));
  await expect(page.getByRole("heading", { level: 1, name: "Домен 2" })).toBeVisible();
});

// И-139: план, отчёт и уведомление называли открытую папку, а не ту, которую переносят
test("открыта другая папка: план, отчёт и уведомление называют ту, которую переносят", async ({ page, openApp }) => {
  await openApp(`#node=${ROOMS}&tab=gen`);
  await move(page, row(page, "Помещения"), "Ночной обход");
  await row(page, "Главное здание").click();
  await expect(page.getByRole("treeitem", { selected: true })).toContainText("Главное здание");
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("План: «Помещения», 1 изменение");
  await clickApply(dialog.getByRole("button", { name: /^Применить/ }));
  await expect(page.locator(".ttu").filter({ hasText: "Применено" })).toContainText("Применено: «Помещения»");
  await page.locator("#hdStatus .rs-btn").click();
  const report = page.getByRole("dialog");
  await expect(report).toContainText("«Помещения»");
  await expect(report).not.toContainText("«Главное здание»");
});

test("открыта другая папка, переносят две: план говорит, сколько их; очистка и сброс называют обе", async ({
  page,
  openApp,
}) => {
  await openApp(`#node=${ROOMS}&tab=gen`);
  await move(page, row(page, "Помещения"), "Ночной обход");
  await move(page, row(page, "Входная группа"), "Ночной обход");
  await row(page, "Главное здание").click();
  await plan(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("План: 2 объекта, 2 изменения");
  await expect(dialog).toContainText("Помещения");
  await expect(dialog).toContainText("Входная группа");
  const both = /«Помещения», «Входная группа»|«Входная группа», «Помещения»/;
  await dialog.getByRole("button", { name: "Очистить" }).click();
  const cleared = page.locator(".ttu").filter({ hasText: "План очищен" });
  await expect(cleared).toContainText(both);
  await cleared.getByRole("button", { name: "Вернуть" }).click();
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(page.locator(".ttu").filter({ hasText: "сброшены" })).toContainText(both);
});
