import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Правка Максима 2026-12-14 (cc82b662): «Применить к другим…» камеры — детектор переходит с видом и настройками
// источника, пропущенное названо в плане и отчёте. Старая — tests/ui-kopiya-detektorov-kamery.js
const CAM = "30000038-0000-4000-8000-000000000000"; // «Парковка», Axis P3245-LV, сервер «Центр/Сервер — Офис» (Linux)
const SMOKE = "39990001-0000-4000-8000-000000000001";
const LIN = "39990002-0000-4000-8000-000000000000";
const WIN = "39990003-0000-4000-8000-000000000000";
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const FILE = "/opt/AxxonSoft/AxxonOne/Models/fire_smoke_v1.ann";

interface Unit {
  uid: string;
  kind?: string;
  parentId?: string | null;
  name?: string;
  properties: Record<string, unknown>;
}
const camera = (uid: string, name: string, serverId: string, ip: string) => ({
  uid,
  kind: "camera",
  parentId: null,
  domainId: DOMAIN,
  name,
  version: "1",
  properties: { vendor: "Axis", model: "P3245-LV", ip, port: 80, serverId, enabled: true },
  status: { link: "online" },
});
/** Набор demo и ещё: детектор «Только дым» с настройками у «Парковки», две камеры той же модели — на Linux и на Windows. */
function units(): unknown[] {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { units: all } = JSON.parse(readFileSync(file, "utf8")) as { units: unknown[] };
  return [
    ...all,
    {
      uid: SMOKE,
      kind: "det",
      parentId: CAM,
      domainId: DOMAIN,
      name: "Только дым",
      version: "1",
      properties: {
        builtin: false,
        detectorKind: "other",
        analyticsKind: "fireSmoke",
        enabled: true,
        fireTarget: "smoke",
        confirmFrames: 9,
        ignoreMonochrome: true,
        neuralNet: { file: FILE },
        zone: {
          shape: "rect",
          points: [
            [0.1, 0.2],
            [0.9, 0.85],
          ],
        },
      },
      status: { link: "online" },
    },
    camera(LIN, "Копия Linux", "20000001-0000-4000-8000-000000000000", "10.99.0.11"),
    camera(WIN, "Копия на Windows", "20000011-0000-4000-8000-000000000000", "10.99.0.12"),
  ];
}

async function open(page: Page, url: string, ui: "old" | "new") {
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch: { units: units() } }),
  });
  expect(res.ok).toBe(true);
  await go(page, url, ui);
}
/** Открыть карточку «Парковки» заново. */
async function go(page: Page, url: string, ui: "old" | "new") {
  await page.goto("about:blank");
  await page.goto(`${url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#node=${CAM}&tab=gen`);
}
const detectorsOf = async (url: string, cam: string) => {
  const list = (await (await fetch(`${url}/units?parentId=${cam}&implements=vms.detector/1&limit=200`)).json()) as {
    items: Unit[];
  };
  return Promise.all(list.items.map(async (u) => (await (await fetch(`${url}/units/${u.uid}`)).json()) as Unit));
};

// Окно старой — #bmodal без роли
const modal = (page: Page) => page.getByRole("dialog").or(page.locator("#bmodal.open"));
/** Окно «Применить к другим…»: отметить детекторы и камеры, показать план. */
async function planFor(page: Page, dets: readonly string[], cams: readonly string[]) {
  await page.locator("main").getByRole("button", { name: "Применить к другим…" }).click();
  const dialog = modal(page);
  for (const d of dets) await dialog.getByRole("checkbox", { name: new RegExp(`^${d}`) }).check();
  await dialog.getByRole("button", { name: "Далее" }).click();
  const search = dialog.getByPlaceholder("Имя, IP, модель, сервер…");
  // Сначала окно показывает камеры той же модели: модель новой камеры консоль может ещё не знать
  await dialog.getByRole("button", { name: /^Фильтр списка/ }).click();
  await dialog.getByRole("button", { name: /^все/ }).click();
  for (const c of cams) {
    await search.fill(c);
    await dialog.getByRole("checkbox", { name: new RegExp(c) }).check();
  }
  await dialog.getByRole("button", { name: `Показать план (${cams.length})` }).click();
  await expect(modal(page).locator(".bk-table")).toBeVisible();
  return modal(page);
}

test("камера: «Применить к другим…» — детектор переходит с видом и настройками, пропущенное названо", async ({
  page,
  stand,
  ui,
}) => {
  await open(page, stand.url, ui);

  await test.step("план называет вид и настройки, файл для Windows пропущен с причиной", async () => {
    const plan = await planFor(page, ["Только дым"], ["Копия Linux", "Копия на Windows"]);
    const row = plan.getByRole("row", { name: /Детектор «Только дым» \(Детектор дыма и огня\)/ });
    await expect(row).toContainText("Перейдут настройки: Что искать: Дым");
    await expect(row).toContainText("Измерений подряд до сработки: 9");
    await expect(row).toContainText("fire_smoke_v1.ann");
    await expect(row).toContainText("Зоны и размеры на кадре задают на каждой камере отдельно");
    await expect(plan.locator(".bk-table")).not.toContainText("Другой");
    const cut = plan.getByRole("row", { name: /Не перейдут настройки детектора «Только дым»/ });
    await expect(cut).toContainText(
      "«Копия на Windows» — Нейросеть: сервер «Сервер — Удалённый офис» работает на Windows: свой файл нейросети не задают",
    );
    await plan.getByRole("button", { name: "Применить (2)" }).click();
  });

  await test.step("на сервере: вид и настройки источника, у Windows — без файла, зон и «Выключен» нет", async () => {
    const made = async (cam: string) => (await detectorsOf(stand.url, cam)).find((d) => d.name === "Только дым");
    await expect.poll(async () => !!(await made(LIN)) && !!(await made(WIN)), { timeout: 10_000 }).toBe(true);
    const lin = (await made(LIN))?.properties;
    const win = (await made(WIN))?.properties;
    expect(lin).toMatchObject({
      detectorKind: "other",
      analyticsKind: "fireSmoke",
      fireTarget: "smoke",
      confirmFrames: 9,
      ignoreMonochrome: true,
      neuralNet: { file: FILE },
      enabled: true,
    });
    expect(lin).not.toHaveProperty("zone");
    expect(win).toMatchObject({ analyticsKind: "fireSmoke", fireTarget: "smoke", confirmFrames: 9 });
    expect(win?.["neuralNet"]).toBeUndefined();
  });

  await test.step("такой детектор уже есть: план называет причину, применять нечего", async () => {
    await go(page, stand.url, ui);
    const plan = await planFor(page, ["Только дым"], ["Копия Linux"]);
    await expect(plan.locator(".bk-table")).toContainText(
      "«Копия Linux» — у камеры уже есть такой детектор. Его настройки меняет «Применить к другим…» в меню детектора",
    );
    await expect(plan.getByRole("button", { name: "Применить (0)" })).toBeDisabled();
  });

  await test.step("тот же вид с другим именем: план говорит, что появится ещё один", async () => {
    await go(page, stand.url, ui);
    const plan = await planFor(page, ["Дым и огонь"], ["Копия Linux"]);
    await expect(plan.locator(".bk-table")).toContainText(
      "Детектор этого вида с другим именем уже есть, появится ещё один: «Копия Linux» — Только дым",
    );
    await expect(plan.getByRole("button", { name: "Применить (1)" })).toBeEnabled();
  });
  expect((await detectorsOf(stand.url, LIN)).length).toBe(1);
});
