import { expect, onPageError, test } from "../stand.ts";

test.use({ ui: "new" });
const CAMERA = "30000013-0000-4000-8000-000000000000";
const UNKNOWN = "30000299-0000-4000-8000-000000000000";
const OTHER = "30000122-0000-4000-8000-000000000000";
/** Черновик вкладки в sessionStorage */
const KEPT = "consolem.webui.draft";

test("черновик переживает перезагрузку, пароль — нет", async ({ page, openApp }) => {
  page.on("dialog", (d) => void d.accept());
  await openApp(`#node=${UNKNOWN}`);
  await page.getByLabel("Заголовок").fill("После перезагрузки");
  await page.getByLabel("Пароль", { exact: true }).fill("secret-1");
  await expect(page.getByText(/Не применено: 2/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("Консоль вернула черновик вкладки: 1 объект")).toBeVisible();
  await expect(page.getByLabel("Заголовок")).toHaveValue("После перезагрузки");
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
  expect(await page.evaluate("JSON.stringify([localStorage, sessionStorage])")).not.toContain("secret-1");
});

// Тост «Применено» приходит раньше, чем консоль перечитает объект и снимет его правки: вкладку перезагрузили в этот
// миг — применённое не возвращается черновиком (находка сценариев целей 2026-12-18, docs/tests-reorg.md, 10.6). Миг
// короткий, и событие потока его сокращает: черновик вкладки сценарий берёт в этот миг и кладёт в новую загрузку
test("перезагрузка сразу после «Применить» не возвращает применённое черновиком", async ({ page, openApp }) => {
  // Правка другой камеры ждёт в черновике: по ней видно, что консоль вернула черновик, и только её
  await openApp(`#node=${OTHER}&tab=gen`);
  const ip = () => page.getByRole("region", { name: "Подключение" }).getByLabel(/^IP-адрес/);
  await ip().fill("192.168.2.96");
  await page.evaluate(`location.hash = "#node=${CAMERA}&tab=gen"`);
  await expect(ip()).not.toHaveValue("192.168.2.96");
  await ip().fill("192.168.2.97");
  let sent = false;
  let free = () => {};
  const held = new Promise<void>((go) => (free = go));
  // После операции объект консоль перечитает не сразу: правка остаётся в черновике вкладки
  await page.route(
    (url) => url.pathname === "/operations" || url.pathname === `/units/${CAMERA}`,
    async (route) => {
      if (route.request().method() === "POST") sent = true;
      else if (sent) await held;
      await route.continue().catch(() => undefined);
    },
  );
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить/ })
    .click();
  await expect(page.getByText(/^Применено/)).toBeVisible();
  const kept = () => page.evaluate((key) => sessionStorage.getItem(key), KEPT);
  const atApply = await kept();
  expect(atApply).toContain("192.168.2.97");
  expect(atApply).toContain("192.168.2.96");
  free();
  await expect.poll(kept).not.toContain("192.168.2.97");
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: KEPT, value: atApply ?? "" });
  await page.reload();
  await expect(page.getByText("Консоль вернула черновик вкладки: 1 объект")).toBeVisible();
  await expect(ip()).toHaveValue("192.168.2.97");
  await expect(page.getByText(/^Не применено/)).toHaveCount(0);
  await page.evaluate(`location.hash = "#node=${OTHER}&tab=gen"`);
  await expect(ip()).toHaveValue("192.168.2.96");
  await expect(page.getByText(/^Не применено: 1 изменение/)).toBeVisible();
});

test("скрытые разделы остаются скрытыми", async ({ page, openApp }) => {
  await openApp();
  await page.getByRole("button", { name: "Скрыть разделы" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Показать разделы" })).toBeVisible();
});

// Адреса, которые разослала прежняя консоль
const main = "main";
for (const [link, at, text] of [
  [`#node=${CAMERA}&tab=rec`, main, "Хранилища и запись"],
  [`#node=${CAMERA}&tab=gen&slice=cam&group=server`, main, "Подключение"],
  [`#app=srvs&node=20000001-0000-4000-8000-000000000000&tab=svc`, main, "Самодиагностика"],
  [`#app=dev&view=sys&node=${CAMERA}`, main, "Главный вход"],
  [`#node=${UNKNOWN}&form=all`, main, "Незнакомый объект 1"],
  ["#opt=ntp", main, "Сервер времени"],
  ["#log", main, "Категория"],
] as const)
  test(`прежняя ссылка ${link.replace(/[0-9a-f-]{36}/, "…")}`, async ({ page, openApp }) => {
    const failed: string[] = [];
    onPageError(page, (e) => failed.push(e));
    await openApp(link);
    await expect(page.locator(at).getByText(text).first()).toBeVisible();
    expect(failed).toEqual([]);
  });

test("ссылка, вставленная в адрес открытой консоли", async ({ page, openApp }) => {
  await openApp();
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await page.evaluate(`location.hash = "#node=${UNKNOWN}"`);
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Незнакомый объект 1");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Домен");
});

test("та же ссылка, вставленная ещё раз, возвращает к своему объекту", async ({ page, openApp, browserName }) => {
  const link = `#node=${CAMERA}`;
  await openApp(link);
  const path = page.getByRole("navigation", { name: "Путь к объекту" });
  await expect(path).toContainText("Главный вход");
  // Два раза подряд: после первого возврата адрес тот же, а шаг истории другой
  const rail = (name: string) => page.getByRole("tab", { name, exact: true });
  for (const section of ["Права", "Опции"]) {
    await rail(section).click();
    await expect(rail(section)).toHaveAttribute("aria-selected", "true");
    await expect(path).toHaveCount(0);
    await page.goto(new URL(link, page.url()).href);
    await expect(path).toContainText("Главный вход");
  }
  // WebKit на тот же адрес загружает страницу заново: история консоли начинается с этого места
  if (browserName === "webkit") return;
  // Переход по ссылке — один шаг: «Назад» ведёт туда, откуда пришли
  await page.goBack();
  await expect(rail("Опции")).toHaveAttribute("aria-selected", "true");
});

test("ссылка ещё раз, а правка правила не применена: сначала вопрос", async ({ page, openApp, browserName }) => {
  test.skip(browserName === "webkit", "e2e/BROWSERS.md: WebKit на тот же адрес загружает страницу заново");
  const link = "#rule=70000005-0000-4000-8000-000000000000";
  await openApp(link);
  const heading = (name: string) => page.getByRole("heading", { name });
  await expect(heading("Открыть шлагбаум")).toBeVisible();
  await page.getByRole("treeitem", { name: "Сирена по двери" }).click();
  const rate = page.getByLabel("Запусков в минуту");
  await rate.fill("9");
  const paste = () => page.goto(new URL(link, page.url()).href);
  await paste();
  const ask = page.getByRole("dialog", { name: "Изменения не применены" });
  await ask.getByRole("button", { name: "Остаться" }).click();
  await expect(rate).toHaveValue("9");
  await paste();
  await ask.getByRole("button", { name: "Сбросить и перейти" }).click();
  await expect(heading("Открыть шлагбаум")).toBeVisible();
  await page.goBack();
  await expect(heading("Сирена по двери")).toBeVisible();
});

test("рельс возвращает туда, где человек был в разделе", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const tab = page.locator(".tab.on");
  await expect(tab).toHaveText("Архив");
  const rail = (name: string) => page.getByRole("navigation").getByText(name, { exact: true }).first();
  await rail("Права").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Права");
  await rail("Оборудование").click();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Главный вход");
  await expect(tab).toHaveText("Архив");
});
