import type { Locator, Page } from "@playwright/test";
import { clickApply, expect, skipCountdown, test } from "../stand.ts";

// Скрипты сервера и действие «Запустить скрипт» (прототип 196, пункты F281, F285, F286, F291, F292 отчёта о пробелах)
test.use({ ui: "new", look: "asIs" });

const OFFICE = "20000001-0000-4000-8000-000000000000";
const REMOTE = "20000011-0000-4000-8000-000000000000";
const GUARD = "20000010-0000-4000-8000-000000000000";

interface Script {
  uid: string;
  name: string;
  parentId: string;
  properties: Record<string, unknown>;
}
const json = async <T>(url: string, body?: object) => {
  const res = await fetch(
    url,
    body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  if (!res.ok) throw new Error(`${url}: ${String(res.status)} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
};
const scripts = async (url: string) => (await json<{ items: Script[] }>(`${url}/units?kind=script&limit=200`)).items;
/** Скрипт по имени: номера у набора свои */
async function script(url: string, name: string) {
  const found = (await scripts(url)).find((x) => x.name === name);
  if (!found) throw new Error(`нет скрипта «${name}»`);
  return found;
}
const main = (page: Page) => page.locator("#main");
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const row = (page: Page, name: string) => main(page).getByRole("row").filter({ hasText: name });
const text = (at: Page | Locator) => at.getByRole("textbox", { name: "Текст скрипта" });
const plan = (page: Page) => page.getByRole("button", { name: /^Показать план/ });
async function openScripts(page: Page) {
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("treeitem", { name: /^Скрипты/ }).click();
  await expect(main(page).getByRole("heading", { name: "Скрипты", level: 1 })).toBeVisible();
}
const loaded = (name: string, body: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(body) });

test.describe("список", () => {
  test("скрипты всех серверов: сервер, источник, состояние; поиск и отбор", async ({ page, openApp }) => {
    await openApp();
    await openScripts(page);
    await expect(row(page, "Опрос метеостанции")).toContainText("Центр/Сервер — ОфисТекстВключён");
    await expect(row(page, "Отчёт за смену")).toContainText("Выключен");
    await expect(row(page, "Выгрузка номеров в 1С")).toContainText("Сервер — Удалённый офисФайл на серверевключён", {
      ignoreCase: true,
    });
    const rows = main(page).locator(".scr-tab tbody tr");
    await expect(rows).toHaveCount(4);
    // Ищут и по имени сервера
    await main(page).getByPlaceholder("Имя скрипта или сервера").fill("охрана");
    await expect(rows).toHaveText([/Температура в серверной/]);
    await main(page).getByPlaceholder("Имя скрипта или сервера").fill("");
    await main(page).getByRole("button", { name: "Фильтр списка" }).click();
    await main(page)
      .getByRole("button", { name: /^Выключен/ })
      .click();
    await expect(rows).toHaveText([/Отчёт за смену/]);
  });

  test("плитка «Скрипты» на карточке сервера открывает список этого сервера", async ({ page, openApp }) => {
    await openApp(`#node=${OFFICE}`);
    await page
      .getByRole("main")
      .getByRole("button", { name: /^Скрипты/ })
      .click();
    const rows = main(page).locator(".scr-tab tbody tr");
    await expect(rows).toHaveText([/Опрос метеостанции/, /Отчёт за смену/]);
    // Новый скрипт — сразу для этого сервера
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    await expect(dialog(page, "Новый скрипт").getByRole("combobox", { name: "Сервер" })).toHaveValue(OFFICE);
  });
});

test.describe("новый скрипт", () => {
  test("текст: чего не хватает, Tab и Enter в поле кода, скрипт выключен, пока его не включат", async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    await openScripts(page);
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    const create = box.getByRole("button", { name: "Создать", exact: true });
    await expect(create).toBeDisabled();
    await expect(box).toContainText("Чтобы создать скрипт, указать имя, выбрать сервер.");
    await box.getByLabel("Имя").fill("Проверка связи");
    await box.getByRole("combobox", { name: "Сервер" }).selectOption(OFFICE);
    await text(box).click();
    await page.keyboard.type("while True:");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type("ping()");
    await page.keyboard.press("Enter");
    await page.keyboard.type("wait(60)");
    await expect(text(box)).toHaveValue("while True:\n    ping()\n    wait(60)");
    // Esc и Tab уводят из поля, окно остаётся
    await page.keyboard.press("Escape");
    await expect(box).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(text(box)).not.toBeFocused();
    await expect(text(box)).toHaveValue("while True:\n    ping()\n    wait(60)");
    await create.click();
    await expect(main(page).getByRole("heading", { level: 1 })).toContainText("Проверка связи");
    await expect(page.getByText("Скрипт «Проверка связи» создан")).toBeVisible();
    const made = await script(stand.url, "Проверка связи");
    expect(made.parentId).toBe(OFFICE);
    expect(made.properties).toMatchObject({
      enabled: false,
      sourceType: "body",
      body: "while True:\n    ping()\n    wait(60)",
    });
  });

  test("файл на сервере: путь выбирают кнопкой «Обзор…» на его сервере", async ({ page, openApp, stand }) => {
    await openApp();
    await openScripts(page);
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    await box.getByLabel("Имя").fill("Выгрузка 2");
    await box.getByRole("combobox", { name: "Сервер" }).selectOption(REMOTE);
    await box.getByRole("radio", { name: "Файл на сервере" }).click();
    await expect(text(box)).toHaveCount(0);
    await expect(box).toContainText("Чтобы создать скрипт, указать путь к файлу.");
    const path = box.getByLabel(/^Путь к файлу/);
    await path.fill("C:\\AxxonSoft\\Scripts\\old.py");
    await box.getByRole("button", { name: "Обзор…" }).click();
    const files = dialog(page, "Выбрать файл на сервере «Сервер — Удалённый офис»");
    await files.getByRole("option", { name: /plates_export\.py/ }).click();
    await files.getByRole("button", { name: "Выбрать файл" }).click();
    await expect(path).toHaveValue("C:\\AxxonSoft\\Scripts\\plates_export.py");
    await box.getByRole("switch", { name: "Включён" }).click();
    await box.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(main(page).getByRole("heading", { level: 1 })).toContainText("Выгрузка 2");
    expect((await script(stand.url, "Выгрузка 2")).properties).toMatchObject({
      enabled: true,
      sourceType: "file",
      path: "C:\\AxxonSoft\\Scripts\\plates_export.py",
    });
  });

  test("отказ сервера стоит у своего поля, окно и введённое остаются", async ({ page, openApp, stand }) => {
    await openApp();
    await openScripts(page);
    // Пустой путь консоль сама не отправит: сервер отвечает на испорченный запрос настоящим отказом
    await page.route(/\/units(\?|$)/, async (route) => {
      const sent = route.request();
      if (sent.method() !== "POST") return route.fallback();
      const body = (sent.postData() ?? "").replace("C:\\\\Scripts\\\\report.py", "");
      return route.continue({ postData: body });
    });
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    await box.getByLabel("Имя").fill("Плохой путь");
    await box.getByRole("combobox", { name: "Сервер" }).selectOption(REMOTE);
    await box.getByRole("radio", { name: "Файл на сервере" }).click();
    const path = box.getByLabel(/^Путь к файлу/);
    await path.fill("C:\\Scripts\\report.py");
    await box.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(path).toHaveAttribute("aria-invalid", "true");
    await expect(box.getByRole("alert")).toBeVisible();
    await expect(path).toHaveValue("C:\\Scripts\\report.py");
    expect((await scripts(stand.url)).some((x) => x.name === "Плохой путь")).toBe(false);
    // Поле поправили — отметка снята
    await path.fill("C:\\Scripts\\report2.py");
    await expect(path).not.toHaveAttribute("aria-invalid", "true");
  });

  test("ответ о создании потерялся: открыт созданный скрипт, второго нет", async ({ page, openApp, stand }) => {
    await openApp();
    await openScripts(page);
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    // Имя такое же, как у скрипта, который уже есть: открыть надо не его
    await box.getByLabel("Имя").fill("Опрос метеостанции");
    await box.getByRole("combobox", { name: "Сервер" }).selectOption(OFFICE);
    await box.getByRole("textbox", { name: "Текст скрипта" }).fill("print('один раз')");
    await page.route(/\/units$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fetch();
      return route.abort();
    });
    await box.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(box).toHaveCount(0);
    await expect(main(page).getByRole("textbox", { name: "Текст скрипта" })).toHaveValue("print('один раз')");
    const made = (await scripts(stand.url)).filter((x) => x.name === "Опрос метеостанции");
    expect(made).toHaveLength(2);
  });

  test("сервер из отбора удалён из домена: его не подставляют, сервер выбирают", async ({ page, openApp }) => {
    await page.route(/\/units(\?|\/)/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const got = await route.fetch();
      const body = (await got.json()) as { items?: { uid: string; properties: Record<string, unknown> }[] };
      for (const u of body.items ?? []) if (u.uid === OFFICE) u.properties["allocated"] = false;
      return route.fulfill({ response: got, json: body });
    });
    await openApp();
    await openScripts(page);
    await page.getByRole("button", { name: "Фильтр списка" }).click();
    await page.getByRole("button", { name: /^(Центр\/)?Сервер — Офис/ }).click();
    await page.keyboard.press("Escape");
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    await box.getByLabel("Имя").fill("Куда?");
    await expect(box.getByRole("combobox", { name: "Сервер" })).toHaveValue("");
    await expect(box).toContainText("Чтобы создать скрипт, выбрать сервер.");
    await expect(box.getByRole("button", { name: "Создать", exact: true })).toBeDisabled();
  });
});

test.describe("карточка", () => {
  test("правка текста: план называет строку, сервер хранит новый текст", async ({ page, openApp, stand }) => {
    const { uid, properties } = await script(stand.url, "Отчёт за смену");
    await openApp(`#script=${uid}`);
    await expect(text(page)).toHaveValue(String(properties["body"]));
    const lines = String(properties["body"]).split("\n");
    lines[0] = "# Отчёт за сутки";
    await text(page).fill(lines.join("\n"));
    await main(page).getByRole("switch", { name: "Включён" }).click();
    await plan(page).click();
    const box = page.getByRole("dialog");
    await expect(box).toContainText("Текст, строка 1");
    await expect(box).toContainText("# Отчёт за сутки");
    // Остального текста в плане нет
    await expect(box).not.toContainText(lines[1] ?? "");
    await clickApply(box.getByRole("button", { name: /^Применить/ }));
    const now = (await script(stand.url, "Отчёт за смену")).properties;
    expect(now).toMatchObject({ enabled: true, body: lines.join("\n") });
  });

  test("«Загрузить из файла»: поверх текста — с вопросом; не тот файл — причина", async ({ page, openApp, stand }) => {
    const { uid, properties } = await script(stand.url, "Опрос метеостанции");
    const was = String(properties["body"]);
    await openApp(`#script=${uid}`);
    const file = main(page).locator("input[type=file]");
    await file.setInputFiles(loaded("weather.exe", "x"));
    await expect(page.getByText("Выбрать файл .py или .txt")).toBeVisible();
    await file.setInputFiles({ ...loaded("weather.py", ""), buffer: Buffer.from([77, 90, 0, 1]) });
    await expect(page.getByText("«weather.py» — не текстовый файл")).toBeVisible();
    await expect(text(page)).toHaveValue(was);

    const ask = dialog(page, "Заменить текст скрипта?").or(page.getByRole("alertdialog"));
    await file.setInputFiles(loaded("weather.py", "import os\r\n"));
    await ask.getByRole("button", { name: "Отменить" }).click();
    await expect(text(page)).toHaveValue(was);
    await file.setInputFiles(loaded("weather.py", "import os\r\n"));
    await ask.getByRole("button", { name: "Заменить" }).click();
    await expect(text(page)).toHaveValue("import os\n");
    await expect(page.getByText("Текст взят из файла «weather.py»")).toBeVisible();
    // Текст пока в черновике
    expect((await script(stand.url, "Опрос метеостанции")).properties["body"]).toBe(was);
  });

  test("в новом скрипте файл даёт и имя; пустое поле заменяют без вопроса", async ({ page, openApp }) => {
    await openApp();
    await openScripts(page);
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    await box.locator("input[type=file]").setInputFiles(loaded("door_report.txt", "print(1)"));
    await expect(text(box)).toHaveValue("print(1)");
    await expect(box.getByLabel("Имя")).toHaveValue("door_report");
  });

  test("без права на сервер: текста нет и причина названа, менять нечем", async ({ page, openApp, stand }) => {
    const { uid } = await script(stand.url, "Опрос метеостанции");
    await openApp(`#script=${uid}`);
    await expect(text(page)).toBeVisible();
    // Пусконаладчик с «Программированием», но без права admin на сервер
    interface Role {
      id: string;
      name: string;
      global: { feat: string[] };
      spread?: unknown;
    }
    const { version, roles } = await json<{ version: string; roles: Role[] }>(`${stand.url}/access`);
    const role = structuredClone(roles.find((r) => r.name === "Пусконаладчик"));
    if (!role) throw new Error("нет роли");
    delete role.spread;
    role.global.feat = ["WEB_UI_LOGIN", "DEVICES_SETUP", "PROGRAMMING_SETUP"];
    await json(`${stand.url}/access/apply`, {
      version,
      changes: [{ kind: "role", op: "set", id: role.id, value: role }],
      history: [],
      cellHistory: [],
    });
    await json(`${stand.url}/test/act-as`, { login: "commissioning" });
    await page.reload();
    await expect(main(page).getByRole("heading", { level: 1 })).toContainText("Опрос метеостанции");
    await expect(main(page)).toContainText(
      "Текст скрипта не показан. Вы не можете изменить этот объект. Для этого нужен уровень доступа к серверу «Администрирование».",
    );
    await expect(text(page)).toHaveCount(0);
    await expect(main(page).getByText("Загрузить из файла")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: "Ещё" })).toHaveCount(0);
    await expect(main(page).getByRole("switch")).toHaveCount(0);
    await expect(main(page).getByRole("textbox", { name: "Имя" })).toBeDisabled();
    // Новый скрипт этот сервер не примет: причина — у поля «Сервер», до отправки
    await openScripts(page);
    await main(page).getByRole("button", { name: "Скрипт", exact: true }).click();
    const box = dialog(page, "Новый скрипт");
    await box.getByLabel("Имя").fill("Без права");
    await box.getByRole("combobox", { name: "Сервер" }).selectOption(OFFICE);
    await expect(box.getByRole("alert")).toHaveText(
      "Создать здесь скрипт нельзя: для этого нужен уровень доступа к серверу «Администрирование».",
    );
    await expect(box.getByRole("button", { name: "Создать", exact: true })).toBeDisabled();
  });
});

test.describe("удаление", () => {
  /** Правило, которое запускает файл скрипта программой */
  const runs = (url: string, name: string, uid: string, path: string) =>
    json(`${url}/rules`, {
      ...{ name, enabled: true, logOnly: false, logOnlySince: null, start: "manual", runMode: "manual" },
      ...{
        operatorMenu: false,
        ratePerMinute: 6,
        windowSec: 0,
        runAt: null,
        repeat: "skip",
        triggers: [],
        conditions: [],
      },
      ...{ owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true },
      steps: [
        {
          type: "unitAction",
          action: "program",
          params: { path },
          target: { include: [{ uid }], exclude: [], gone: [], fromEvent: false },
        },
      ],
    });

  test("окно называет, что остановится, файл и правила, которые его запускают; удаление можно отменить", async ({
    page,
    openApp,
    stand,
  }) => {
    const { uid, properties } = await script(stand.url, "Выгрузка номеров в 1С");
    const path = String(properties["path"]);
    await page.clock.install();
    await openApp();
    await runs(stand.url, "Выгрузка по кнопке", REMOTE, path);
    // Тот же путь на другом сервере — другой файл
    await runs(stand.url, "Чужой файл", OFFICE, path);
    await page.goto(`${stand.url}/webui/dist/e2e/index.html#script=${uid}`);
    await page.reload();
    const remove = async () => {
      await main(page).getByRole("button", { name: "Ещё" }).click();
      await page.getByRole("menuitem", { name: /^Удалить/ }).click();
      const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
      await expect(ask).toContainText("Сервер «Сервер — Удалённый офис» остановит скрипт");
      await expect(ask).toContainText(`Файл ${path} останется на сервере`);
      await expect(ask).toContainText("Этот файл запускает правило: «Выгрузка по кнопке»");
      await expect(ask).not.toContainText("Чужой файл");
      await ask.getByRole("textbox").fill("1");
      await ask.getByRole("button", { name: "Удалить", exact: true }).click();
      await expect(ask).toHaveCount(0);
    };
    await remove();
    await page.getByRole("button", { name: "Отменить", exact: true }).first().click();
    await skipCountdown(page);
    expect((await scripts(stand.url)).some((x) => x.uid === uid)).toBe(true);

    await remove();
    await skipCountdown(page);
    await expect.poll(async () => (await scripts(stand.url)).some((x) => x.uid === uid)).toBe(false);
    // Страницы скрипта больше нет — открыт список
    await expect(main(page).getByRole("heading", { name: "Скрипты", level: 1 })).toBeVisible();
    await expect(row(page, "Выгрузка номеров в 1С")).toHaveCount(0);
  });

  test("правил у файла нет или консоль их не прочитала — окно говорит об этом", async ({ page, openApp, stand }) => {
    const { uid } = await script(stand.url, "Выгрузка номеров в 1С");
    const ask = page.getByRole("dialog").or(page.getByRole("alertdialog"));
    const open = async () => {
      await main(page).getByRole("button", { name: "Ещё" }).click();
      await page.getByRole("menuitem", { name: /^Удалить/ }).click();
    };
    await openApp(`#script=${uid}`);
    await open();
    await expect(ask).toContainText("Правила этот файл не запускают");
    await page.route(/\/rules(\?|$)/, (route) => route.fulfill({ status: 500, json: {} }));
    await page.reload();
    await open();
    await expect(ask).toContainText("Консоль не прочитала правила: запускают ли они этот файл, неизвестно");
    await expect(ask).not.toContainText("Правила этот файл не запускают");
  });
});

test.describe("действие «Запустить скрипт»", () => {
  /** Новое правило с этим действием, его окно открыто */
  async function start(page: Page, action = "Запустить скрипт") {
    await page.getByRole("tab", { name: "Автоматизация" }).click();
    await page.getByRole("button", { name: "Правило", exact: true }).first().click();
    const wizard = dialog(page, "Новое правило");
    await wizard.getByRole("radio", { name: /^Вручную/ }).click();
    await wizard.getByRole("button", { name: "Далее" }).click();
    await wizard.getByRole("button", { name: "Создать правило" }).click();
    await main(page).getByRole("combobox", { name: "Добавить действие", exact: true }).selectOption({ label: action });
    return dialog(page, "Новый шаг 1");
  }
  async function choose(page: Page, step: Locator, names: string[]) {
    await step
      .getByRole("button", { name: /^(Выбрать сервер|Центр|Сервер)/ })
      .first()
      .click();
    const pick = dialog(page, /^Выбрать/);
    for (const name of names) {
      await pick.getByRole("textbox").fill(name);
      await pick.getByRole("checkbox", { name: new RegExp(`^${name}`) }).click();
    }
    await pick.getByRole("button", { name: "Готово" }).click();
    await expect(pick).toHaveCount(0);
  }
  const field = (step: Locator) => step.getByLabel(/^Скрипт/);

  test("файлы — с выбранного сервера; правило хранит имя без окончания", async ({ page, openApp, stand }) => {
    await openApp();
    const step = await start(page);
    await expect(field(step)).toBeDisabled();
    await expect(field(step)).toContainText("Сначала выбрать сервер");
    await choose(page, step, ["Центр/Сервер — Офис"]);
    await expect(field(step).getByRole("option")).toHaveText([
      "Выбрать скрипт",
      "backup-config",
      "restart-printer",
      "send-report",
    ]);
    await expect(step).toContainText("/opt/AxxonSoft/AxxonOne/UserScripts");
    await field(step).selectOption("restart-printer");
    await step.getByRole("button", { name: "Добавить шаг" }).click();
    await main(page).getByLabel("Название").fill("Перезапуск принтера");
    await plan(page).click();
    await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
    const { items } = await json<{ items: { name: string; steps: object[] }[] }>(`${stand.url}/rules`);
    expect(items.find((r) => r.name === "Перезапуск принтера")?.steps).toMatchObject([
      { action: "script", params: { script: "restart-printer" }, target: { include: [{ uid: OFFICE }] } },
    ]);
  });

  test("серверов несколько: у файла названы те, где его нет", async ({ page, openApp }) => {
    await openApp();
    const step = await start(page);
    await choose(page, step, ["Центр/Сервер — Офис", "Центр/Сервер — Цех"]);
    const options = field(step).getByRole("option");
    await expect(options.filter({ hasText: "siren-test" })).toHaveText(
      "siren-test — нет на серверах: Центр/Сервер — Офис",
    );
    await expect(options.filter({ hasText: "send-report" })).toHaveText(
      "send-report — нет на серверах: Центр/Сервер — Цех",
    );
  });

  test("сервер сменили, и файла там нет — причина у поля; без связи имя вводят сами", async ({ page, openApp }) => {
    await openApp();
    const step = await start(page);
    await choose(page, step, ["Центр/Сервер — Офис"]);
    await field(step).selectOption("send-report");
    // Снять «Офис», отметить «Цех»
    await choose(page, step, ["Центр/Сервер — Офис", "Центр/Сервер — Цех"]);
    await expect(step.getByRole("alert")).toHaveText(
      "На сервере нет файла «send-report»: действие не выполнится. Выбрать другой файл.",
    );
    await expect(field(step)).toHaveValue("send-report");
    await choose(page, step, ["Центр/Сервер — Цех", "Сервер — Охрана"]);
    await expect(step).toContainText("Консоль не прочитала список скриптов.");
    await field(step).fill("night-mode");
    await expect(field(step)).toHaveValue("night-mode");
  });

  test("«Запустить программу на сервере»: подсказка меняет действие на «Запустить скрипт»", async ({
    page,
    openApp,
  }) => {
    await openApp();
    const step = await start(page, "Запустить программу на сервере");
    await choose(page, step, ["Центр/Сервер — Цех"]);
    await expect(step).toContainText(
      "Файлы .bat и .sh из папки UserScripts запускает действие «Запустить скрипт». Путь к файлу для него не нужен.",
    );
    await step.getByLabel(/^Путь к программе/).fill("/opt/AxxonSoft/AxxonOne/UserScripts/siren-test.sh");
    await step.getByLabel("Аргументы").fill("--loud");
    await step.getByRole("button", { name: "Заменить действие" }).click();
    // Окно открыто, сервер прежний, файл взят из пути, аргументы целы
    await expect(field(step)).toHaveValue("siren-test");
    await expect(field(step)).toBeFocused();
    await expect(step.getByLabel("Параметры запуска")).toHaveValue("--loud");
    await expect(step.getByRole("button", { name: /Сервер — Цех/ })).toBeVisible();
    await expect(step.getByRole("button", { name: "Заменить действие" })).toHaveCount(0);
  });

  test("«Запустить программу на сервере»: «Обзор…» открывает сервер действия", async ({ page, openApp }) => {
    await openApp();
    const step = await start(page, "Запустить программу на сервере");
    await choose(page, step, ["Сервер — Удалённый офис"]);
    await step.getByRole("button", { name: "Обзор…" }).click();
    await expect(dialog(page, "Выбрать файл на сервере «Сервер — Удалённый офис»")).toBeVisible();
  });
});

test("скрипты живут в «Автоматизации»: в дереве оборудования их нет, поиск их находит", async ({ page, openApp }) => {
  await openApp(`#node=${GUARD}`);
  // Под сервером только скрипт: раскрывать нечего
  const at = page.getByRole("treeitem", { selected: true });
  await expect(at).toContainText("Сервер — Охрана");
  await expect(at).not.toHaveAttribute("aria-expanded");

  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("серверной");
  await page.keyboard.press("Escape");
  await page.getByRole("treeitem", { name: /Температура в серверной/ }).click();
  await expect(main(page).getByRole("heading", { level: 1 })).toContainText("Температура в серверной");

  // Общий поиск из другого раздела ведёт на ту же страницу
  await page.getByRole("tab", { name: "Опции" }).click();
  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("метеостан");
  await page.getByRole("option", { name: /Опрос метеостанции/ }).click();
  await expect(main(page).getByRole("heading", { level: 1 })).toContainText("Опрос метеостанции");
  await expect(page.getByRole("tab", { name: "Автоматизация" })).toHaveAttribute("aria-selected", "true");
});
