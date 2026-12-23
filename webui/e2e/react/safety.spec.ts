import type { Page } from "@playwright/test";
import { applyOptions, undoOptions } from "../options-plan.ts";
import { expect, test } from "../stand.ts";

test.use({ ui: "new" });

const WAREHOUSE = "20000002-0000-4000-8000-000000000000";
const DOMAIN = "10000001-0000-4000-8000-000000000000";

interface Unit {
  properties: Record<string, unknown>;
}
const domain = async (url: string) => ((await (await fetch(`${url}/units/${DOMAIN}`)).json()) as Unit).properties;

test("F305: реакция на нарушение целостности — список из четырёх, запись в политику", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  const select = page.getByLabel("Если целостность системы нарушена");
  await expect(select.locator("option")).toHaveText([
    "Предупредить администраторов",
    "Предупредить всех пользователей",
    "Не пускать пользователей без прав администратора",
    "Остановить необязательные службы",
  ]);
  await select.selectOption({ label: "Предупредить всех пользователей" });
  await applyOptions(page);
  await expect
    .poll(
      async () =>
        ((await (await fetch(`${stand.url}/access/policy`)).json()) as { integrityAction: string }).integrityAction,
    )
    .toBe("warnAll");
});

test("F305: полоса вверху — имя сервера, ссылка на карточку, крестик скрывает", async ({ page, openApp }) => {
  await openApp();
  const note = page.getByRole("alert").filter({ hasText: "Целостность системы нарушена" });
  await expect(note).toContainText("Сервер — Склад");
  await note.getByRole("button", { name: "Сервер — Склад" }).click();
  await expect(page.getByText("Файл запрещён")).toBeVisible();
  await note.getByRole("button", { name: "Скрыть" }).click();
  await expect(note).toHaveCount(0);
});

test("F305: карточка сервера — состояние, проверка, три файла с причинами", async ({ page, openApp }) => {
  await openApp(`#node=${WAREHOUSE}&tab=gen`);
  await expect(page.getByText("Нарушена").first()).toBeVisible();
  await expect(page.getByText("1 842")).toBeVisible();
  await expect(page.getByText("Файл запрещён")).toBeVisible();
  await expect(page.getByText("Файл изменён")).toBeVisible();
  await expect(page.getByText("Файл не найден")).toBeVisible();
  await page.getByPlaceholder("Найти файл").fill("Injector");
  await expect(page.getByText("Файл изменён")).toHaveCount(0);
});

test("F335: предпросмотр — переключение ничего не меняет, «Выбрать этот вид» ставит правку в план", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  await expect(page.getByLabel("Вид водяного знака")).toBeVisible();
  await page.getByRole("button", { name: "Предпросмотр…" }).click();
  const win = page.getByRole("dialog");
  await expect(win.getByRole("radio")).toHaveCount(5);
  await win.getByRole("radio", { name: /Крупный яркий/ }).click();
  await expect(win.locator(".wm-layer span").first()).toBeVisible();
  expect((await domain(stand.url))["watermarkPreset"]).toBeUndefined();
  await win.getByRole("button", { name: "Отмена" }).click();
  expect((await domain(stand.url))["watermarkPreset"]).toBeUndefined();
  await page.getByRole("button", { name: "Предпросмотр…" }).click();
  await page
    .getByRole("dialog")
    .getByRole("radio", { name: /Крупный яркий/ })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Выбрать этот вид" }).click();
  await expect(page.getByLabel("Вид водяного знака").locator("option:checked")).toHaveText("Крупный яркий");
  expect((await domain(stand.url))["watermarkPreset"], "до «Применить» сервер прежний").toBeUndefined();
  await applyOptions(page);
  expect((await domain(stand.url))["watermarkPreset"]).toBe("largeBright");
  await undoOptions(page);
  await expect.poll(async () => (await domain(stand.url))["watermarkPreset"]).toBeUndefined();
});

interface Stand {
  url: string;
}
const json = { "Content-Type": "application/json" };
const open = async (page: Page, stand: Stand, hash = "") => page.goto(`${stand.url}/webui/dist/e2e/index.html${hash}`);
const setPolicy = async (stand: Stand, integrityAction: string) => {
  const { version } = (await (await fetch(`${stand.url}/access/policy`)).json()) as { version: string };
  const res = await fetch(`${stand.url}/access/policy`, {
    method: "PATCH",
    headers: { ...json, "If-Match": `"${version}"`, "Content-Type": "application/merge-patch+json" },
    body: JSON.stringify({ integrityAction }),
  });
  expect(res.ok).toBe(true);
};
const actAs = (stand: Stand, login: string) =>
  fetch(`${stand.url}/test/act-as`, { method: "POST", headers: json, body: JSON.stringify({ login }) });

test("F305: полоса у человека без прав администратора — только при «Предупредить всех»", async ({ page, stand }) => {
  // Остальные три реакции полосу ему не показывают; консоль к этому времени прочитала и серверы, и политику
  for (const action of ["warnAdmins", "blockNonAdmins", "stopServices"]) {
    await actAs(stand, "root");
    await setPolicy(stand, action);
    await actAs(stand, "dmitry");
    const read = [
      page.waitForResponse((r) => r.url().includes("/access/policy")),
      page.waitForResponse((r) => /\/units\?.*vms\.server/.test(decodeURIComponent(r.url()))),
    ];
    await open(page, stand);
    await Promise.all(read);
    await page.evaluate("new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))");
    await expect(page.getByRole("alert").filter({ hasText: "Целостность системы нарушена" })).toHaveCount(0);
  }
  await actAs(stand, "root");
  await setPolicy(stand, "warnAll");
  await actAs(stand, "dmitry");
  await open(page, stand);
  await expect(page.getByRole("alert").filter({ hasText: "Целостность системы нарушена" })).toContainText(
    "Сервер — Склад",
  );
});

test("F305: крестик скрывает полосу, новое нарушение возвращает её; имена — до трёх ссылками, больше — два и число", async ({
  page,
  stand,
}) => {
  const broken = new Set([WAREHOUSE]);
  const bad = {
    state: "compromised",
    checkedAt: "2026-12-17T12:00:00Z",
    filesChecked: 1800,
    manifest: "trusted",
    files: [{ path: "/opt/x.so", error: "modified" }],
  };
  await page.route(/\/units\?/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items?: { uid: string; status?: { observed?: Record<string, unknown> } }[] };
    for (const u of body.items ?? []) if (broken.has(u.uid) && u.status?.observed) u.status.observed["integrity"] = bad;
    await route.fulfill({ response: res, json: body });
  });
  await open(page, stand);
  const note = page.getByRole("alert").filter({ hasText: "Целостность системы нарушена" });
  await expect(note).toContainText("Целостность системы нарушена: Сервер — Склад.");
  await note.getByRole("button", { name: "Скрыть" }).click();
  await expect(note).toHaveCount(0);
  // Сервер сообщил второе и третье нарушение: стенд шлёт поток после сброса, консоль читает серверы заново
  broken.add("20000001-0000-4000-8000-000000000000").add("20000004-0000-4000-8000-000000000000");
  await fetch(`${stand.url}/test/reset`, { method: "POST", headers: json, body: JSON.stringify({ fixture: "demo" }) });
  await expect(note).toContainText("на серверах: ");
  await expect(note.getByRole("button", { name: /Сервер/ })).toHaveCount(3);
  broken.add("20000006-0000-4000-8000-000000000000");
  await fetch(`${stand.url}/test/reset`, { method: "POST", headers: json, body: JSON.stringify({ fixture: "demo" }) });
  await expect(note).toContainText("и ещё 2");
  await expect(note.getByRole("button", { name: /Сервер/ })).toHaveCount(2);
});

test("F335: у доменов разные виды — окно пишет только в выбранный домен", async ({ page, stand }) => {
  const patch = async (uid: string, watermarkPreset: string) => {
    const unit = (await (await fetch(`${stand.url}/units/${uid}`)).json()) as { version: string };
    const res = await fetch(`${stand.url}/units/${uid}`, {
      method: "PATCH",
      headers: { "If-Match": `"${unit.version}"`, "Content-Type": "application/merge-patch+json" },
      body: JSON.stringify({ properties: { watermarkPreset } }),
    });
    expect(res.ok).toBe(true);
  };
  await patch(DOMAIN, "large");
  await open(page, stand, "#opt=sec");
  await page.getByRole("button", { name: "Предпросмотр…" }).click();
  const win = page.getByRole("dialog");
  await expect(win.getByText("У доменов разные виды")).toBeVisible();
  await win.getByLabel("Домен").selectOption({ label: "Домен 2" });
  await win.getByRole("radio", { name: /Мелкий частый/ }).click();
  await win.getByRole("button", { name: "Выбрать этот вид" }).click();
  await applyOptions(page);
  const read = async (uid: string) =>
    ((await (await fetch(`${stand.url}/units/${uid}`)).json()) as Unit).properties["watermarkPreset"];
  await expect.poll(() => read("10000002-0000-4000-8000-000000000000")).toBe("smallDense");
  expect(await read(DOMAIN)).toBe("large");
  expect(await read("10000003-0000-4000-8000-000000000000")).toBeUndefined();
});

test("F335: выбран домен без связи — вид показан словами, «Предпросмотр…» закрыт с причиной", async ({
  page,
  stand,
}) => {
  await open(page, stand, "#opt=sec");
  await expect(page.getByRole("button", { name: "Предпросмотр…" })).toBeEnabled();
  await page.getByRole("button", { name: "Все домены" }).click();
  await page.getByRole("menuitemradio", { name: /Домен 4/ }).click();
  const preview = page.getByRole("button", { name: "Предпросмотр…" });
  await expect(preview).toBeDisabled();
  await expect(preview).toHaveAttribute("title", /Нет домена на связи/);
  await expect(page.getByLabel("Вид водяного знака").locator("option:checked")).toHaveText("Средний");
});
