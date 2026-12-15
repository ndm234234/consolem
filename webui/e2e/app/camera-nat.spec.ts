import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// docs/react-decisions.md, «Сверка 2026-12-12», С-3: камера за NAT (status.observed.direct: false, профиль vms.camera/1)
const CAMERA = "30000013-0000-4000-8000-000000000000"; // «Главный вход», поворотная, с пресетами

interface Unit {
  uid: string;
  status?: { observed?: Record<string, unknown> };
}
/** Набор demo, где камера за NAT. */
function natUnits(): Unit[] {
  const file = path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json");
  const { units } = JSON.parse(readFileSync(file, "utf8")) as { units: Unit[] };
  return units.map((u) =>
    u.uid === CAMERA ? { ...u, status: { ...u.status, observed: { ...u.status?.observed, direct: false } } } : u,
  );
}

async function openNat(page: Page, url: string, ui: "old" | "new", tab: string) {
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: false, fixturePatch: { units: natUnits() } }),
  });
  expect(res.ok).toBe(true);
  await page.goto(`${url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#node=${CAMERA}&tab=${tab}`);
}

const TURN = "Камера за NAT. Связи с ней нет, поэтому отсюда нельзя поворачивать камеру";
const PRESETS =
  "Камера за NAT. Связи с ней нет, поэтому отсюда нельзя двигать камеру и запоминать положение. Подпись пресета можно";

test("С-3. Камера за NAT: поворот и запись положения пресета выключены с причиной, подпись пресета правится", async ({
  page,
  stand,
  ui,
}) => {
  await openNat(page, stand.url, ui, "ptz");
  const side = page.getByRole("complementary");
  await expect(side.getByText(TURN)).toBeVisible();
  await expect(side.getByText(PRESETS)).toBeVisible();
  for (const name of ["Вверх", "Вправо", "Ручка джойстика", "Приблизить", "Фокус ближе"])
    await expect(side.getByRole("button", { name, exact: true })).toBeDisabled();
  await expect(side.getByRole("slider", { name: "Скорость стрелок" })).toBeDisabled();
  // Команду ptz.test сервер принимает и у камеры за NAT
  await expect(page.locator("main").getByRole("button", { name: "Проверить поворот" })).toBeEnabled();
  await expect(side.getByRole("button", { name: "Записать нынешнее положение 1", exact: true })).toBeDisabled();
  await expect(side.getByRole("button", { name: "Запомнить", exact: true })).toBeDisabled();
  // Подпись пресета устройству не идёт: её можно править и за NAT
  const label = side.getByRole("textbox", { name: "Имя пресета 1", exact: true });
  await expect(label).toBeEditable();
  const put = page.waitForRequest((r) => r.method() === "PUT" && /\/presets\/1$/.test(new URL(r.url()).pathname));
  await label.fill("Вход за NAT");
  await label.press("Enter");
  await label.blur();
  expect(JSON.parse((await put).postData() ?? "{}")).toEqual({ name: "Вход за NAT" });
});
