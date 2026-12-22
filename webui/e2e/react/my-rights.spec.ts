import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Группа «Права вошедшего действуют в самой консоли» раздела «Права и безопасность» — F297, F316, F339
test.use({ ui: "new" });

interface Role {
  id: string;
  name: string;
  global: { feat: string[]; ur: string };
  kindAccess: Record<string, string>;
  folderAccess: Record<string, Record<string, string>>;
  spread?: unknown;
}
const json = async (url: string, body?: object) => {
  const res = await fetch(
    url,
    body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as unknown;
};
const actAs = (url: string, login: string) => json(`${url}/test/act-as`, { login });
/** Права роли меняет администратор, как в разделе «Права». */
async function setRole(url: string, name: string, change: (role: Role) => void) {
  const { version, roles } = (await json(`${url}/access`)) as { version: string; roles: Role[] };
  const row = roles.find((r) => r.name === name);
  if (!row) throw new Error(`нет роли ${name}`);
  const value = structuredClone(row);
  delete value.spread;
  change(value);
  await json(`${url}/access/apply`, {
    version,
    changes: [{ kind: "role", op: "set", id: row.id, value }],
    history: [],
    cellHistory: [],
  });
}
/** Пусконаладчик (commissioning) с этими функциями и уровнем камер. */
const engineer = async (url: string, feat: string[], cam = "FULL") => {
  await setRole(url, "Пусконаладчик", (role) => {
    role.global.feat = ["WEB_UI_LOGIN", ...feat];
    role.kindAccess["cam"] = cam;
    for (const f of Object.values(role.folderAccess)) if (f["cam"]) f["cam"] = cam;
  });
  await actAs(url, "commissioning");
};
const camera = async (url: string) => {
  const { items } = (await json(`${url}/units?kind=camera&limit=1`)) as { items: { uid: string; name: string }[] };
  const [first] = items;
  if (!first) throw new Error("камер нет");
  return first;
};
const apps = (page: Page) => page.getByRole("navigation", { name: "Разделы", exact: true }).getByRole("tab");
const reopen = async (page: Page, hash = "") => {
  const url = page.url().split("#")[0] ?? "";
  await page.goto("about:blank");
  await page.goto(url + hash);
};
const note = (page: Page, text: string) => page.getByRole("note").filter({ hasText: text });

test.describe("разделы", () => {
  for (const [login, list] of [
    ["commissioning", ["Оборудование", "Опции", "Обучение"]],
    ["olga", ["Опции", "Экспорт", "Журнал", "Обучение"]],
    ["chief.guard", ["Права", "Опции", "Экспорт", "Журнал", "Обучение"]],
  ] as const)
    test(`${login} видит только разделы своих функций`, async ({ page, openApp, stand }) => {
      await openApp();
      await actAs(stand.url, login);
      await page.reload();
      await expect(apps(page)).toHaveText([...list]);
    });

  test("без «Входа в веб-интерфейс» — экран «Нет доступа к консоли»", async ({ page, openApp, stand }) => {
    await openApp();
    await actAs(stand.url, "contractor");
    await page.reload();
    await expect(page.getByText("Нет доступа к консоли")).toBeVisible();
    await expect(page.getByText("Вы вошли как «contractor»")).toBeVisible();
    await expect(apps(page)).toHaveCount(0);
  });

  test("система не называет прав — консоль как раньше", async ({ page, openApp, stand }) => {
    await page.route(/\/me(\?|$)/, async (route) => {
      const answer = await route.fetch();
      const me = (await answer.json()) as Record<string, unknown>;
      delete me["rights"];
      await route.fulfill({ response: answer, json: me });
    });
    await openApp();
    await actAs(stand.url, "olga");
    await page.reload();
    await expect(apps(page).filter({ hasText: "Оборудование" })).toBeVisible();
    await expect(apps(page).filter({ hasText: "Автоматизация" })).toBeVisible();
  });
});

test.describe("камера", () => {
  const FEATURE = "Для этого нужна функция роли «Настройка устройств»";

  test("уровень ниже полного: поля закрыты, причина названа, пункты меню закрыты", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["DEVICES_SETUP"], "ARCH_MANAGE");
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=gen`);
    await expect(note(page, "нужен уровень доступа к камере «Полный»")).toBeVisible();
    await page.getByRole("button", { name: "Ещё" }).click();
    await expect(page.getByRole("menuitem", { name: "Переименовать" })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("menuitem", { name: "Удалить" })).toHaveCount(0);
  });

  test("только «Настройка архивов»: меняется одна запись", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["ARCHIVES_SETUP"]);
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=rec`);
    await expect(note(page, `${FEATURE}. Запись этой камеры в хранилища вы можете изменить.`)).toBeVisible();
    await expect(page.getByRole("main").getByRole("combobox").first()).toBeEnabled();
    await page.getByRole("button", { name: "Видео", exact: true }).click();
    await expect(note(page, FEATURE)).toBeVisible();
    // Без права на камеру свойства потоков не видны
    await expect(page.getByRole("main").getByText("Потоки", { exact: true })).toHaveCount(0);
  });

  test("только «Настройка устройств»: запись закрыта, остальное открыто", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["DEVICES_SETUP"]);
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=rec`);
    await expect(note(page, "Вы не можете изменить запись этой камеры")).toBeVisible();
    await page.getByRole("button", { name: "Просмотр", exact: true }).click();
    await expect(page.getByRole("note").filter({ hasText: "Вы не можете изменить" })).toHaveCount(0);
  });

  test("только «Настройка детекторов»: детектор добавляют, камеру не меняют", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["DETECTORS_SETUP"]);
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=det`);
    await expect(note(page, "Детекторы этой камеры вы можете добавить и изменить.")).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: "Детектор", exact: true })).toBeVisible();
  });
});

test.describe("настройка прав пользователей", () => {
  test("«Права на папки и объекты»: роль закрыта, её папки и исключения открыты", async ({ page, openApp, stand }) => {
    await openApp();
    await actAs(stand.url, "chief.guard");
    await page.reload();
    await page.getByRole("treeitem").filter({ hasText: "Оператор" }).first().click();
    await expect(page.getByText("Вы меняете только права на папки и исключения.")).toBeVisible();
    await expect(page.getByLabel("Имя роли")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Новая роль" })).toHaveCount(0);
    await page.getByRole("tab", { name: /Исключения/ }).click();
    await expect(page.getByRole("main").getByRole("combobox").first()).toBeEnabled();
  });

  test("функция и уровень — один список; консоль пишет их вместе", async ({ page, openApp, stand }) => {
    await openApp();
    await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Права").click();
    await page.getByRole("treeitem").filter({ hasText: "Оператор" }).first().click();
    await page.getByLabel("Настройка прав пользователей").selectOption({ label: "Права на папки и объекты" });
    await page.getByRole("button", { name: "Применить…" }).click();
    await clickApply(page.getByRole("dialog").getByRole("button", { name: "Применить", exact: true }));
    await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);
    const { roles } = (await json(`${stand.url}/access`)) as { roles: Role[] };
    const { feat, ur } = roles.find((r) => r.name === "Оператор")?.global ?? { feat: [], ur: "" };
    expect([feat.includes("USERS_RIGHTS_SETUP"), ur]).toEqual([true, "DEV"]);
  });
});

test.describe("обходные пути", () => {
  const read = (url: string, uid: string) =>
    json(`${url}/units/${uid}`) as Promise<{ name: string; properties: Record<string, unknown> }>;

  test("меню строки, чью карточку не открывали: имя не правится, причина названа", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["DEVICES_SETUP"], "ARCH_MANAGE");
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=gen`);
    await expect(note(page, "нужен уровень доступа к камере «Полный»")).toBeVisible();
    const { items } = (await json(`${stand.url}/units?kind=camera&limit=200`)) as {
      items: { uid: string; name: string }[];
    };
    const others = items.filter((c) => c.uid !== uid).map((c) => c.name);
    const rows = page.getByRole("treeitem");
    const find = async () =>
      (await rows.allInnerTexts()).findIndex((text) =>
        others.includes(
          text
            .trim()
            .replace(/^\d+\.\s*/, "")
            .split("\n")[0] ?? "",
        ),
      );
    // Строки дерева приходят позже карточки
    await expect.poll(find).toBeGreaterThanOrEqual(0);
    const at = await find();
    await rows.nth(at).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Переименовать" }).click();
    await expect(page.getByRole("status").filter({ hasText: "«Полный»" })).toBeVisible();
    await expect(rows.getByRole("textbox")).toHaveCount(0);
  });

  test("права сняли после правки: план убирает её, сервер её не получает", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["DEVICES_SETUP"]);
    const { uid, name } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=gen`);
    await page.getByRole("textbox", { name: "Имя", exact: true }).fill("Новое имя");
    await page.keyboard.press("Tab");
    const apply = page.getByRole("button", { name: /^Применить/ }).first();
    await expect(apply).toBeVisible();
    await actAs(stand.url, "root");
    await engineer(stand.url, ["DEVICES_SETUP"], "ARCH_MANAGE");
    await expect(note(page, "нужен уровень доступа к камере «Полный»")).toBeVisible();
    await page.getByRole("button", { name: /^Показать план/ }).click();
    await expect(page.getByText(`Консоль убрала из плана правки объекта «${name}»`)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await read(stand.url, uid)).name).toBe(name);
  });

  test("«Применить настройки к другим»: записи без «Настройки архивов» и папок в окне нет", async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    await engineer(stand.url, ["DEVICES_SETUP"]);
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=gen`);
    await page.getByRole("button", { name: "Ещё" }).click();
    await page.getByRole("menuitem", { name: /Применить настройки к другим/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("checkbox", { name: /Видео/ }).first()).toBeVisible();
    for (const group of [/Привязка к архиву/, /Настройки записи/, /Расположение/])
      await expect(dialog.getByRole("checkbox", { name: group })).toHaveCount(0);
  });

  test("выборка камер ниже «Полного»: запись меняется, остальное в план не идёт", async ({ page, openApp, stand }) => {
    await openApp();
    await engineer(stand.url, ["DEVICES_SETUP", "ARCHIVES_SETUP"], "ARCH_MANAGE");
    const { uid } = await camera(stand.url);
    await reopen(page, `#node=${uid}&tab=gen`);
    await page.getByRole("checkbox", { name: "Отметить «Входные группы»" }).first().click();
    await page.getByLabel("Имя пользователя").fill("guard");
    await expect(page.locator("#bulkFoot")).not.toContainText(/операци/);
    await page.getByRole("button", { name: "Архив", exact: true }).click();
    await page.getByLabel("Режим", { exact: true }).selectOption({ label: "Всегда" });
    await expect(page.locator("#bulkFoot")).toContainText("Изменится: 1 параметр");
  });
});
