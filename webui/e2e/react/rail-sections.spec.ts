import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Состав рельса задаёт система (контракт 0.113.0, запрос владельца 201003Z, п. 5)
interface Section {
  id: string;
  label?: { text: string };
  layouts?: string[];
}
const agents = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "../../../api/fixtures/agents.json"), "utf8"),
) as { layouts: { id: string }[]; me: object };
const label = (text: string) => ({ key: `section.${text}`, text, lang: "ru" });
const MODELS: Section = { id: "agent.models", label: label("Модели"), layouts: ["agent.models"] };
const LINES: Section = { id: "agent.lines", label: label("Конвейеры агентов"), layouts: ["agent.pipelines"] };
const OBJECTS: Section = { id: "objects", label: label("Агенты") };
const JOURNAL: Section = { id: "journal" };

const rail = (page: Page) => page.getByRole("tablist", { name: "Разделы" }).getByRole("tab");
const current = (page: Page) => page.getByRole("tablist", { name: "Разделы" }).getByRole("tab", { selected: true });
const row = (page: Page, text: string) => page.getByRole("treeitem").filter({ hasText: text });

/** Стенд с набором, у которого свои разделы. */
async function open(
  page: Page,
  url: string,
  sections: Section[],
  hash = "",
  { fixture = "agents", ...more }: { fixture?: string; layouts?: object[] } = {},
) {
  const reset = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fixture,
      freezeClock: false,
      fixturePatch: { reference: { capabilities: { sections } }, ...more },
    }),
  });
  expect(reset.status, await reset.text()).toBeLessThan(300);
  await page.goto(`${url}/webui/dist/e2e/index.html?${String(Date.now())}${hash}`);
}

test("один раздел без «Оборудования»: дерево и карточка", async ({ page, stand }) => {
  await open(page, stand.url, [MODELS]);
  await expect(rail(page)).toHaveText(["Модели"]);
  await row(page, "Локальная модель").click();
  await expect(page.getByRole("main")).toContainText("Локальная модель");
  // Раскладка одна — выбирать срез не из чего
  await expect(page.getByRole("button", { name: "По моделям" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Конвейеры", exact: true })).toHaveCount(0);
});

test("два дерева: у каждого свои объекты, «Оборудование» показывает остальные раскладки", async ({ page, stand }) => {
  await open(page, stand.url, [MODELS, OBJECTS, JOURNAL]);
  await expect(rail(page)).toHaveText(["Модели", "Агенты", "Журнал"]);
  await expect(current(page)).toHaveText("Модели");
  await expect(row(page, "Локальная модель")).toBeVisible();
  await rail(page).filter({ hasText: "Агенты" }).click();
  await expect(page.getByRole("button", { name: "Конвейеры" })).toBeVisible();
  await expect(page.getByRole("button", { name: "По моделям" })).toHaveCount(0);
  // Рельс помнит место каждого раздела
  await rail(page).filter({ hasText: "Модели" }).click();
  await row(page, "Локальная модель").click();
  await rail(page).filter({ hasText: "Агенты" }).click();
  await rail(page).filter({ hasText: "Модели" }).click();
  await expect(page.getByRole("main")).toContainText("Локальная модель");
  await page.goBack();
  await expect(current(page)).toHaveText("Агенты");
});

test("ссылка и поиск открывают раздел, где объект лежит; «Назад» возвращает", async ({ page, stand }) => {
  await open(page, stand.url, [LINES, MODELS], "#node=agent-Support_1");
  await expect(page.getByRole("main")).toContainText("Агент поддержки");
  await expect(current(page)).toHaveText("Модели");
  await expect(row(page, "Агент поддержки")).toBeVisible();

  await rail(page).filter({ hasText: "Конвейеры" }).click();
  await expect(current(page)).toHaveText("Конвейеры агентов");
  const search = page.getByRole("combobox").first();
  await search.fill("Локальная модель");
  await page.getByRole("option").filter({ hasText: "Локальная модель" }).first().click();
  await expect(current(page)).toHaveText("Модели");
  await expect(page.getByRole("main")).toContainText("Локальная модель");
  await page.goBack();
  await expect(current(page)).toHaveText("Конвейеры агентов");
});

test("двадцать разделов: все на рельсе, край показывает, что есть ещё", async ({ page, stand }) => {
  const source = agents.layouts.find((l) => l.id === "agent.models");
  const ids = Array.from({ length: 20 }, (_, i) => `agent.n${String(i + 1)}`);
  await open(
    page,
    stand.url,
    ids.map((id, i) => ({ id, label: label(`Раздел ${String(i + 1)}`), layouts: [id] })),
    "",
    { layouts: ids.map((id) => ({ ...source, id })) },
  );
  await expect(rail(page)).toHaveText(ids.map((_, i) => `Раздел ${String(i + 1)}`));
  const list = page.getByRole("tablist", { name: "Разделы" });
  await expect(list).toHaveClass(/more-below/);
  await expect(list).not.toHaveClass(/more-above/);
  await rail(page).last().click();
  await expect(current(page)).toHaveText("Раздел 20");
  await expect(rail(page).last()).toBeInViewport({ ratio: 1 });
  await expect(list).toHaveClass(/more-above/);
  await expect(list).not.toHaveClass(/more-below/);
});

test("незнакомый код раскладки не ломает консоль", async ({ page, stand }) => {
  await open(page, stand.url, [
    { id: "agent.none", layouts: ["agent.nothing"] },
    { ...MODELS, layouts: ["agent.nothing", "agent.models"] },
  ]);
  await expect(rail(page)).toHaveText(["Модели"]);
  await expect(row(page, "Локальная модель")).toBeVisible();
});

test("роль без настройки устройств: раздела с деревом нет", async ({ page, stand }) => {
  await page.route("**/me", async (route) => {
    const answer = await route.fetch();
    const me = (await answer.json()) as object;
    await route.fulfill({
      json: { ...me, rights: { admin: false, feat: ["WEB_UI_LOGIN", "SYSTEM_JOURNAL"], ur: "NO" } },
    });
  });
  await open(page, stand.url, [MODELS, OBJECTS, JOURNAL]);
  await expect(rail(page)).toHaveText(["Журнал"]);
});

test("из журнала — в раздел, где лежит камера, мимо чужих; «Назад» — в журнал", async ({ page, stand }) => {
  const sections = [
    JOURNAL,
    { id: "x.archives", label: label("Архивы"), layouts: ["archives"] },
    { id: "x.places", label: label("Площадки"), layouts: ["folders"] },
  ];
  await open(page, stand.url, sections, "#log", { fixture: "demo" });
  await expect(current(page)).toHaveText("Журнал");
  // Какие разделы рельс выделял по дороге
  const seen: string[] = [];
  await page.exposeFunction("railAt", (name: string) => seen.push(name));
  // Строкой: сценарии проверяются без типов браузера
  await page.evaluate(`new MutationObserver(() => {
    railAt(document.querySelector("#rail [aria-selected=true]")?.textContent ?? "");
  }).observe(document.querySelector("#rail"), { attributes: true, subtree: true })`);
  await page.locator(".pj-r").filter({ hasText: "Камера NVR 7" }).first().click();
  const panel = page.getByRole("complementary", { name: "Подробности события" });
  await panel.getByRole("button", { name: /Открыть видео/ }).click();
  await expect(current(page)).toHaveText("Площадки");
  await expect(page.getByRole("main")).toContainText("Камера NVR 7");
  await expect(page.getByRole("treeitem", { selected: true })).toContainText("Камера NVR 7");
  expect(seen).not.toContain("Архивы");

  await page.goBack();
  await expect(current(page)).toHaveText("Журнал");
});

test("черновик ждёт, пока открыт другой раздел, и применяется", async ({ page, stand }) => {
  await open(page, stand.url, [MODELS, LINES], "#node=model-local&form=all");
  const name = page.getByRole("main").getByRole("textbox", { name: "Имя" }).first();
  await name.fill("Модель в зале");
  await name.press("Tab");
  await rail(page).filter({ hasText: "Конвейеры" }).click();
  await expect(current(page)).toHaveText("Конвейеры агентов");
  await rail(page).filter({ hasText: "Модели" }).click();
  await expect(name).toHaveValue("Модель в зале");
  await page
    .locator("#cardFoot")
    .getByRole("button", { name: /^Показать план/ })
    .click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));
  const saved = (await (await fetch(`${stand.url}/units/model-local`)).json()) as { name: string };
  expect(saved.name).toBe("Модель в зале");
});
