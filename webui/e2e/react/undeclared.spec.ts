import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, onPageError, test } from "../stand.ts";

// Система объявляет не всё (api/BACKEND.md, «Возможности системы»): необъявленное консоль не запрашивает. Операции чтения
// берём из контракта и снимаем партиями — по одной из каждой области, — поэтому новая операция попадает сюда сама.
test.use({ ui: "new" });

// Обязательный минимум: без него консоли или раздела «Оборудование» нет
const CORE = new Set([
  ...["getMe", "getReference", "stream", "listKinds"],
  ...["getTreeChildren", "getTreePaths", "listUnits", "getUnit"],
]);
const NGP = [...CORE, "putStreamWatch", "getKind", "getUnitSchema", "patchUnit"];
const KINDS = ["camera", "det", "server", "archive.local"];
const SECTIONS = ["Автоматизация", "Права", "Опции", "Экспорт", "Журнал"];

interface Operation {
  operationId: string;
  tags: string[];
}
interface Capabilities {
  operations: string[];
  features: string[];
}
const api = path.resolve(import.meta.dirname, "../../../api");
const json = async (file: string) => JSON.parse(await readFile(path.join(api, file), "utf8")) as unknown;
const { paths } = (await json("openapi.json")) as { paths: Record<string, { get?: Operation }> };
const { reference } = (await json("fixtures/demo.json")) as { reference: { capabilities: Capabilities } };
const ALL = reference.capabilities;

const areas = new Map<string, string[]>();
for (const { get } of Object.values(paths)) {
  if (!get || CORE.has(get.operationId) || !ALL.operations.includes(get.operationId)) continue;
  const area = get.tags[0] ?? "";
  areas.set(area, [...(areas.get(area) ?? []), get.operationId]);
}
const batches = Array.from({ length: Math.max(...[...areas.values()].map((ops) => ops.length)) }, (_, i) =>
  [...areas.values()].flatMap((ops) => ops[i] ?? []),
);

/** Пройти по карточкам видов и разделам; ответ — что консоль запросила, а система не объявила. */
async function walk(page: Page, url: string, capabilities: Capabilities): Promise<string[]> {
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch: { reference: { capabilities } } }),
  });
  expect(res.ok).toBe(true);
  const first = async (kind: string, limit: number) => {
    const list = (await (await fetch(`${url}/units?kind=${kind}&limit=${limit}`)).json()) as {
      items: { uid: string }[];
    };
    expect(list.items.length, kind).toBeGreaterThan(0);
    return list.items.map((u) => u.uid);
  };
  // Домены — все: списки лиц и номеров есть не в каждом
  const units = await first("domain", 10);
  for (const kind of KINDS) units.push(...(await first(kind, 1)));

  const alien = new Set<string>();
  const reads: Promise<void>[] = [];
  page.on("response", (r) => {
    if (r.status() !== 404) return;
    const where = `${r.request().method()} ${new URL(r.url()).pathname}`;
    const read = async () => {
      if ((await r.text()).includes("NO_ROUTE")) alien.add(where);
    };
    reads.push(read().catch(() => undefined));
  });
  onPageError(page, (e) => alien.add(`ошибка страницы: ${e}`));
  const settled = async () => {
    await expect(page.locator("#root")).not.toBeEmpty();
    await page.evaluate(() => new Promise((ok) => setTimeout(ok, 250)));
  };
  const everyTab = async () => {
    const tabs = page.locator(".tabs .tab, main [role=tab]");
    for (let i = 0; i < (await tabs.count()); i++) {
      const tab = tabs.nth(i);
      if (!(await tab.isVisible()) || !(await tab.isEnabled())) continue;
      await tab.click();
      await settled();
    }
  };
  for (const uid of units) {
    await page.goto("about:blank");
    await page.goto(`${url}/#node=${uid}`);
    await expect(page.getByRole("navigation", { name: "Разделы", exact: true })).toBeVisible();
    await settled();
    await everyTab();
  }
  const rail = page.getByRole("navigation", { name: "Разделы", exact: true });
  for (const name of SECTIONS) {
    const section = rail.getByText(name, { exact: true });
    if (!(await section.count())) continue;
    await section.click();
    await settled();
    const items = page.locator("#aside [role=treeitem]");
    for (let i = 0; i < Math.min(await items.count(), 8); i++) {
      await items.nth(i).click({ position: { x: 60, y: 10 } });
      await settled();
    }
    await everyTab();
  }
  await Promise.all(reads);
  return [...alien];
}

const only = (has: (op: string) => boolean): Capabilities => ({ ...ALL, operations: ALL.operations.filter(has) });

test.describe("необъявленное консоль не запрашивает", () => {
  test.describe.configure({ timeout: 120_000 });
  for (const [i, gone] of batches.entries())
    test(`партия ${i + 1}: нет ${gone.join(", ")}`, async ({ page, stand }) => {
      expect(
        await walk(
          page,
          stand.url,
          only((op) => !gone.includes(op)),
        ),
      ).toEqual([]);
    });
  test("только чтение, без необязательных возможностей", async ({ page, stand }) => {
    const reads = new Set([...areas.values()].flat());
    const capabilities = only((op) => CORE.has(op) || op === "putStreamWatch" || reads.has(op));
    expect(await walk(page, stand.url, { ...capabilities, features: [] })).toEqual([]);
  });
  test("минимум, как у NGP сейчас", async ({ page, stand }) => {
    expect(await walk(page, stand.url, { ...only((op) => NGP.includes(op)), features: [] })).toEqual([]);
  });
});

test("свойства правила и поля политики вне списка не видны", async ({ page, openApp, stand }) => {
  await openApp();
  const { access } = (await (await fetch(`${stand.url}/reference`)).json()) as { access: object };
  const patch = { ruleFields: [], access: { ...access, policyFields: ["pwdMinLength"] } };
  const res = await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch: { reference: patch } }),
  });
  expect(res.ok).toBe(true);
  await page.reload();
  const rail = page.getByRole("navigation", { name: "Разделы", exact: true });
  await rail.getByText("Автоматизация").click();
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  const filters = page.getByRole("toolbar", { name: "Фильтр правил" });
  await expect(filters.getByRole("button", { name: /Выключен/ })).toBeVisible();
  await expect(filters.getByRole("button", { name: /Только журнал|Приглушены/ })).toHaveCount(0);

  await page.getByRole("treeitem", { name: "Сирена по двери" }).click();
  await expect(page.getByLabel("Запусков в минуту")).toBeVisible();
  for (const text of ["Только журнал", "В меню оператора"])
    await expect(page.getByRole("main").getByText(text)).toHaveCount(0);

  await rail.getByText("Опции").click();
  await page.locator("#aside").getByText("Безопасность").click();
  await expect(page.getByText("Длина пароля, не меньше")).toBeVisible();
  for (const text of ["Сменить пароль через", "Двухфакторная"]) await expect(page.getByText(text)).toHaveCount(0);
});
