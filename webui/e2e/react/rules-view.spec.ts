import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// «Автоматизация»: что показывают окна «Проверка правил», «Состав», «Запустить сейчас» и поиск в шапке
test.use({ ui: "new" });
const rule = (n: string) => `#rule=700000${n}-0000-4000-8000-000000000000`;
const openRules = (page: Page) => page.getByRole("tab", { name: "Автоматизация" }).click();
const finding = (page: Page, name: string, what: string) =>
  page
    .getByRole("dialog")
    .getByRole("row", { name: new RegExp(`^${name} `) })
    .filter({ hasText: what });

test("проверка правил: петля через реле и камеру, кого не достать, переход к другому правилу", async ({
  page,
  openApp,
}) => {
  await openApp();
  await openRules(page);
  await page.getByRole("button", { name: /Проверить все правила/ }).click();
  const dialog = page.getByRole("dialog", { name: "Проверка правил" });
  await expect(dialog.getByRole("row", { name: /^Возможные петли \(\d+\)$/ })).toBeVisible();
  // Реле 0 и вход, который слушает правило, стоят на одном MOXA E1214
  const loop = finding(page, "Сирена по двери", "Щёлкает «Реле 0»");
  await expect(loop).toContainText("срабатывает вход на том же устройстве «MOXA E1214»");
  await expect(finding(page, "Обслуживание — выключить камеры входа", "Выключение камеры")).toContainText(
    "вызовет событие «Обрыв потока камеры» в «Обрыв потока — писать соседнюю»",
  );
  // «Запасной вход» выключен правилом: из двух камер запись начнёт одна
  await expect(finding(page, "Охрана входа ночью", "выполнится частично")).toContainText(
    "недоступно 1 из 2 (без связи или выключено)",
  );
  await loop.getByRole("button", { name: "Открыть «Тревога на периметре»" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Тревога на периметре");
});

test("«Состав»: камеры области, их сервер и связь; щелчок открывает камеру", async ({ page, openApp, stand }) => {
  await openApp(rule("03"));
  const button = page.getByRole("main").getByRole("button", { name: /^Состав \([1-9]\d*\)$/ });
  const n = Number(/\d+/.exec(await button.innerText())?.[0]);
  await button.click();
  const dialog = page.getByRole("dialog", { name: `Состав (${n})` });
  await expect(dialog).toContainText(`весь домен «Домен 1»: сейчас ${n} камер`);
  const url = `${stand.url}/units?domainId=10000001-0000-4000-8000-000000000000&implements=vms.camera/1&limit=1000`;
  const cameras = ((await (await fetch(url)).json()) as { items: { name: string }[] }).items;
  expect(cameras).toHaveLength(n);
  const offline = dialog.getByRole("listitem").filter({ hasText: "Камера NVR 10" });
  await expect(offline.getByRole("img", { name: "Нет связи" })).toBeVisible();
  await expect(offline).toContainText("Центр/Сервер — Офис");
  await dialog.getByRole("button", { name: "Стойка 2", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Путь к объекту" })).toContainText("Стойка 2");
});

test("«Запустить сейчас»: невыполненное условие и выключенная камера названы до запуска", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const url = `${stand.url}/rules/70000002-0000-4000-8000-000000000000`;
  const siren = (await (await fetch(url)).json()) as { version: number };
  // «Главный вход» на охране: условие «снята с охраны» не выполнено в любой час
  const own = "auto changedAt changedBy createdAt createdBy id mute order status version".split(" ");
  const body = Object.fromEntries(Object.entries(siren).filter(([key]) => !own.includes(key)));
  const target = {
    include: [{ uid: "30000013-0000-4000-8000-000000000000" }],
    exclude: [],
    gone: [],
    fromEvent: false,
  };
  const disarmed = { ...body, conditions: [{ kind: "armed", target, value: false }] };
  const put = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": `"${siren.version}"` },
    body: JSON.stringify(disarmed),
  });
  expect(put.ok, await put.text()).toBe(true);
  // Правило консоль уже прочитала: перечитать, не ждать потока событий
  await page.reload();
  await openRules(page);
  const dialog = page.getByRole("dialog");
  const ask = async (name: string) => {
    await page.getByRole("treeitem").filter({ hasText: name }).first().click();
    await page.getByRole("button", { name: "Запустить сейчас" }).click();
    await expect(dialog.getByText("Выполнятся действия:")).toBeVisible();
  };
  await ask("Сирена по двери");
  await expect(dialog).toContainText(/Не выполнено условие: .*Главный вход.* — запуск будет пропущен/);
  await expect(dialog).not.toContainText("Действие не выполнится");
  await dialog.getByRole("button", { name: "Отменить" }).click();

  await ask("Охрана входа ночью");
  await expect(dialog).toContainText(
    "Действие не выполнится: Запасной вход: выключена правилом «Обслуживание — выключить камеры входа»",
  );
  await expect(dialog).not.toContainText("Не выполнено условие");
});

test("поиск в шапке сужает список правил и не трогает фильтры", async ({ page, openApp }) => {
  await openApp();
  await openRules(page);
  const tree = page.getByRole("complementary").getByRole("tree");
  const rules = tree.getByRole("treeitem");
  await expect(rules.filter({ hasText: "Открыть шлагбаум" })).toBeVisible();
  const off = page.getByRole("toolbar", { name: "Фильтр правил" }).getByRole("button", { name: /^Выключены/ });
  const stream = rules.filter({ hasText: "Обрыв потока — писать соседнюю" });
  const light = rules.filter({ hasText: "Свет на складе по датчику" });
  const siren = rules.filter({ hasText: "Сирена по двери" });
  await page.getByPlaceholder(/^Имя, IP/).fill("сирен");
  await expect(rules.filter({ hasText: "Открыть шлагбаум" })).toHaveCount(0);
  await expect(siren).toBeVisible();
  await expect(rules.filter({ hasText: "Проверка сирены по понедельникам" })).toBeVisible();
  // Поиск — внутри фильтра: он остаётся и после поиска
  await page.getByPlaceholder(/^Имя, IP/).fill("");
  await off.click();
  await expect(light).toBeVisible();
  await expect(siren).toHaveCount(0);
  await page.getByPlaceholder(/^Имя, IP/).fill("обрыв");
  await expect(light).toHaveCount(0);
  await expect(stream).toBeVisible();
  await expect(rules.filter({ hasText: "Заполнять пропуски после обрыва связи" })).toHaveCount(0);
  await page.getByPlaceholder(/^Имя, IP/).fill("");
  await expect(off).toHaveAttribute("aria-pressed", "true");
  await expect(light).toBeVisible();
  await expect(siren).toHaveCount(0);
});
