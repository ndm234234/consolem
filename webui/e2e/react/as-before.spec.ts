import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Что прежняя консоль умела, а в React пропадало (отчёт о пробелах: F81, C29, D11, F277, F316)
test.use({ ui: "new" });

const EMAIL = "30000005-0000-4000-8000-000000000000"; // «Email — дежурная смена», сервер — Офис
const NEURAL = "30000027-0002-4000-8000-000000000000"; // нейросетевой трекер, своего сервера у него нет
const FACE_TV = "30000043-0072-4000-8000-000000000003"; // выключен, камера «Переговорная»
const FACE_VA = "30000013-0072-4000-8000-000000000002"; // включён, камера «Главный вход», тот же сервер

interface Unit {
  name: string;
  version: string;
  properties: Record<string, unknown>;
}
const unitOf = async (url: string, uid: string) => (await (await fetch(`${url}/units/${uid}`)).json()) as Unit;
const turn = async (url: string, uid: string, enabled: boolean) => {
  const { version } = await unitOf(url, uid);
  const res = await fetch(`${url}/units/${uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "If-Match": `"${version}"` },
    body: JSON.stringify({ properties: { enabled } }),
  });
  expect(res.ok).toBe(true);
};
const rail = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Разделы", exact: true }).getByText(name, { exact: true });

const openAutomation = async (page: Page, rule: string) => {
  await rail(page, "Автоматизация").click();
  await page.getByRole("treeitem", { name: rule }).click();
};

test("форма по схеме: путь на сервере выбирают кнопкой «Обзор…»", async ({ page, openApp }) => {
  await openApp(`#node=${EMAIL}`);
  await page.locator("main").getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  const path = page.getByLabel("Сертификат SSL");
  await path.fill("D:\\Certs\\old.crt");
  await page.locator("main").getByRole("button", { name: "Обзор…" }).click();
  // Папки — сервера этого объекта, без вопроса о сервере
  const files = page.getByRole("dialog", { name: "Выбрать файл на сервере «Центр/Сервер — Офис»" });
  await files.getByLabel("Имя файла").fill("fullchain.pem");
  await files.getByRole("button", { name: "Выбрать файл" }).click();
  await expect(path).toHaveValue("D:\\Certs\\fullchain.pem");
  await expect(page.getByText("Не применено: 1 изменение")).toBeVisible();
});

test("«Обзор…» у детектора: папки сервера его камеры", async ({ page, openApp }) => {
  await openApp(`#node=${NEURAL}`);
  await page.locator("main").getByRole("button", { name: "Ещё" }).click();
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await page.locator("main").getByRole("button", { name: "Обзор…" }).first().click();
  await expect(page.getByRole("dialog", { name: /^Выбрать файл на сервере «Центр\/Сервер — Офис»$/ })).toBeVisible();
});

const pickFaces = async (page: Page) => {
  await page.getByRole("checkbox", { name: "Отметить «Лица TV»" }).first().click();
  await page.goto(page.url().replace(/#.*/, `#node=${FACE_VA}`));
  await page.getByRole("checkbox", { name: "Отметить «Лица VA»" }).first().click();
  await page
    .locator("main")
    .getByRole("button", { name: /^Включить/ })
    .first()
    .click();
};
test("групповое «Включить»: план называет работающий несовместимый детектор", async ({ page, openApp }) => {
  await openApp(`#node=${FACE_TV}`);
  await pickFaces(page);
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText("уже работает несовместимый детектор «Лица VA» на камере «Главный вход» (Лица TV)");
  await expect(plan.getByRole("button", { name: "Применить (0)" })).toBeDisabled();
});

test("групповое «Включить»: два несовместимых детектора из выборки вместе не включить", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${FACE_TV}`);
  await turn(stand.url, FACE_VA, false);
  await pickFaces(page);
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText("не работает вместе с выбранным детектором «Лица VA» на камере «Главный вход»");
  await expect(plan).toContainText("не работает вместе с выбранным детектором «Лица TV» на камере «Переговорная»");
  await expect(plan.getByRole("button", { name: "Применить (0)" })).toBeDisabled();
});

test("групповое «Включить» у датчиков: о камере для проверки детекторов не спрашивает", async ({
  page,
  openApp,
  stand,
}) => {
  const sensors = ["30000015-0000-4000-8000-000000000000", "30000030-0000-4000-8000-000000000000"] as const;
  await openApp(`#node=${sensors[0]}`);
  for (const uid of sensors) await turn(stand.url, uid, false);
  await page.getByRole("checkbox", { name: "Отметить «Датчик двери»" }).first().click();
  await page.getByRole("checkbox", { name: "Отметить «Датчик вскрытия»" }).first().click();
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).searchParams.get("ids") ?? ""));
  await page
    .locator("main")
    .getByRole("button", { name: /^Включить/ })
    .first()
    .click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Применить (2)" })).toBeEnabled();
  expect(asked).not.toContain("30000013-0000-4000-8000-000000000000"); // их камера
});

interface Rule {
  name: string;
  steps: { action?: string; params?: object; target?: { include: { uid: string }[] } }[];
}
/** Окно выбора устройств: оставить одно. */
const pickOnly = async (page: Page, name: string) => {
  const dialog = page.getByRole("dialog", { name: /^Выбрать:/ });
  await dialog.getByRole("button", { name: "Снять всё" }).click();
  await dialog.getByPlaceholder("Область, название, тип или сервер…").fill(name);
  await dialog
    .getByRole("checkbox", { name: new RegExp(name) })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await expect(dialog).toHaveCount(0);
};
test("правило выключает детектор на время", async ({ page, openApp, stand }) => {
  await openApp();
  await openAutomation(page, "Охрана входа ночью");
  // Человек ищет «детектор»: рядом стоит и обратное действие — «Включить детектор на время»
  await page.getByRole("combobox", { name: "Добавить действие" }).last().click();
  await page.getByPlaceholder("Поиск в списке…").fill("детектор");
  await page.locator(".cbx").getByRole("option", { name: "Выключить камеру, детектор или датчик на время" }).click();
  const step = page.getByRole("group", { name: "Действие 4", exact: true });
  await step.getByLabel("Минут").fill("10");
  await step.getByRole("button", { name: "Устройство из события" }).click();
  await pickOnly(page, "Лица TV");
  await expect(step.getByRole("button", { name: "Лица TV" })).toBeVisible();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan).toContainText("Выключить устройство · Лица TV · 10 мин");
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await expect(page.getByText("Правило применено")).toBeVisible();
  const { items } = (await (await fetch(`${stand.url}/rules`)).json()) as { items: Rule[] };
  const saved = items.find((r) => r.name === "Охрана входа ночью")?.steps.at(-1);
  expect(saved).toMatchObject({ action: "disable", params: { minutes: 10 }, target: { include: [{ uid: FACE_TV }] } });
});

test("«Проверить архив»: только архивы выбранной камеры", async ({ page, openApp }) => {
  await openApp();
  await openAutomation(page, "Охрана входа ночью");
  const step = page.getByRole("group", { name: "Действие 1", exact: true });
  await step.getByLabel("Вид пункта 1").selectOption("Проверить архив");
  const archives = step.getByLabel(/^Архив/).locator("option");
  // Камер две: архив, куда пишут обе
  await expect(archives).toHaveText(["основная запись", "Хранилище — Офис"]);
  await step.getByRole("button", { name: /^2 камеры/ }).click();
  await pickOnly(page, "Переговорная");
  await expect(archives).toHaveText([
    "основная запись",
    "Хранилище — Офис",
    "Сетевое хранилище — NAS",
    "Резерв на сбой — Офис",
  ]);
  // Камера из события: правило слушает «Главный вход», архивы — его
  await step.getByRole("button", { name: "Переговорная" }).click();
  const dialog = page.getByRole("dialog", { name: /^Выбрать:/ });
  await dialog.getByRole("button", { name: "Снять всё" }).click();
  await dialog.getByRole("radio", { name: /^Устройство из события/ }).click();
  await dialog.getByRole("button", { name: "Готово" }).click();
  await expect(archives).toHaveText(["основная запись", "Хранилище — Офис"]);
});

test("число вне предела системы: поле и пределы — в форме и в плане", async ({ page, openApp, stand }) => {
  await openApp();
  await openAutomation(page, "Охрана входа ночью");
  const step = page.getByRole("group", { name: "Действие 1", exact: true });
  const main = page.locator("main");
  const showPlan = page.getByRole("button", { name: /^Показать план/ });
  const plan = page.getByRole("dialog", { name: /^План/ });
  const apply = plan.getByRole("button", { name: /^Применить/ });
  await step.getByLabel("Вид пункта 1").selectOption("Проверить архив");
  await step.getByLabel("Вид детектора").selectOption("Движение");
  for (const name of ["Секунд до события", "Секунд после события"]) {
    // Предел виден до ошибки
    const field = step.getByLabel(`${name} (необязательно), от 0 до 3600`);
    const refusal = `«Проверить архив»: значение поля «${name}» может быть от 0 до 3600.`;
    await field.fill("3601");
    await expect(step.getByRole("alert")).toHaveText("Введите число от 0 до 3600.");
    // Причина — над карточкой и у самого шага
    await expect(main.getByText(refusal)).toHaveCount(2);
    await showPlan.click();
    await expect(plan.getByText(refusal)).toBeVisible();
    await expect(plan).not.toContainText("не заполнено");
    await expect(apply).toBeDisabled();
    await plan.getByRole("button", { name: "Назад" }).click();
    // Поле необязательное: пустое — не ошибка
    await field.fill("");
    await expect(step.getByRole("alert")).toHaveCount(0);
    await expect(main.getByText(/^«Проверить архив»: /)).toHaveCount(0);
    await field.fill("3600");
    await expect(step.getByRole("alert")).toHaveCount(0);
    await expect(main.getByText(refusal)).toHaveCount(0);
  }
  // Обязательное поле другого действия: предел — из его описания, пустое — прежние слова
  await step.getByLabel("Вид пункта 1").selectOption("Включить детектор на время");
  await step.getByLabel("Вид детектора").selectOption("Движение");
  const minutes = step.getByLabel("Минут, от 1 до 1440");
  await minutes.fill("1441");
  await expect(
    main.getByText("«Включить детектор на время»: значение поля «Минут» может быть от 1 до 1440."),
  ).toHaveCount(2);
  await minutes.fill("");
  await expect(main.getByText("«Включить детектор на время»: не заполнено поле «Минут»")).toHaveCount(2);
  await expect(step.getByRole("alert")).toHaveCount(0);
  // Предел только снизу: у записи на время — одна минута
  await step.getByLabel("Вид пункта 1").selectOption("Записывать");
  await step.getByLabel(/^Сколько/).selectOption("min");
  await step.getByLabel("Минут", { exact: true }).fill("0");
  await expect(step.getByRole("alert")).toHaveText("Введите число не меньше 1.");
  await expect(main.getByText("«Записывать»: значение поля «Минут» может быть не меньше 1.")).toHaveCount(2);
  // 3600 принимает и сервер
  await step.getByLabel("Вид пункта 1").selectOption("Проверить архив");
  await step.getByLabel("Вид детектора").selectOption("Движение");
  await step.getByLabel(/^Секунд до события/).fill("3600");
  await step.getByLabel(/^Секунд после события/).fill("3600");
  await showPlan.click();
  await apply.click();
  await expect(plan).toHaveCount(0);
  const { items } = (await (await fetch(`${stand.url}/rules`)).json()) as {
    items: { name: string; steps: { params?: object }[] }[];
  };
  expect(items.find((r) => r.name === "Охрана входа ночью")?.steps[0]?.params).toMatchObject({
    beforeSec: 3600,
    afterSec: 3600,
  });
});

const REFUSED = /\/access(\?|$)/;
const refuse = (page: Page, status: number, code: string) =>
  page.route(REFUSED, (route) =>
    route.fulfill({
      status,
      contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title: code, status, code }),
    }),
  );
test("чтение прав запрещено (403): раздела «Права» в меню нет; сбой — не запрет", async ({ page, openApp }) => {
  await refuse(page, 403, "PERMISSION_DENIED");
  await openApp("#app=acc");
  await expect(rail(page, "Автоматизация")).toBeVisible();
  await expect(rail(page, "Права")).toHaveCount(0);
  await page.unroute(REFUSED);
  await refuse(page, 503, "INTERNAL");
  await page.reload();
  await rail(page, "Права").click();
  await expect(page.getByText(/^Права сейчас недоступны/)).toBeVisible();
});

test("право на «Права» отняли и вернули, пока консоль открыта", async ({ page, openApp, stand }) => {
  // Синхронизация каталога меняет права: сервер шлёт событие access
  // Прошлая синхронизация ещё идёт — сервер отвечает 409: повторить
  const changed = () =>
    expect(async () => {
      const answer = await fetch(`${stand.url}/access/catalogs/b0000001-0000-4000-8000-000000000000/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: null }),
      });
      expect(answer.ok).toBe(true);
    }).toPass({ timeout: 5000 });
  await openApp();
  await rail(page, "Права").click();
  await expect(page.getByRole("heading", { name: "Права" }).first()).toBeVisible();
  await refuse(page, 403, "PERMISSION_DENIED");
  await changed();
  await expect(rail(page, "Права")).toHaveCount(0);
  await expect(page.locator("#tree")).toBeVisible();
  await page.unroute(REFUSED);
  await changed();
  await expect(rail(page, "Права")).toBeVisible();
});
