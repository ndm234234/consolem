import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
// Правка Максима 2026-12-14 (b255486b), то, чего старая не держит: после правки камеры другим пользователем её датчики
// в черновике хранилища — не строки «Добавить» (старая их показывает: docs/react-plan.md, раздел 10)
const ARCH = "50000001-0000-4000-8000-000000000000"; // «Хранилище — Офис»
const HALL = "30000048-0000-4000-8000-000000000000"; // «Коридор 1»: потоки, датчики «Вход 3», «Вход 7»

/** Правка другого пользователя: сервер шлёт её в поток. */
async function patch(url: string, uid: string, properties: object) {
  const { version } = (await (await fetch(`${url}/units/${uid}`)).json()) as { version: string };
  const res = await fetch(`${url}/units/${uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
    body: JSON.stringify({ properties }),
  });
  expect(res.ok).toBe(true);
}

test("хранилище: режим записи камеры против правки другого — моё остаётся, датчики не «Добавить»", async ({
  page,
  stand,
}) => {
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${ARCH}`);
  const mode = page.locator("main").getByRole("combobox", { name: "Режим записи в «Хранилище — Офис»: Коридор 1" });
  await mode.selectOption({ label: "Всегда" });
  // Другой пользователь сменил тот же режим и предзапись
  await patch(stand.url, HALL, { recordMode: "motion", preRecordSec: 9 });
  await page.waitForTimeout(1500);
  await expect(mode).toHaveValue("always");
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("План: «Хранилище — Офис», 1 изменение")).toBeVisible();
  await expect(dialog.getByRole("row", { name: /«Коридор 1»: Режим записи .* Всегда/ })).toBeVisible();
  await expect(dialog).not.toContainText("Добавить");
  await expect(dialog).not.toContainText("Вход 3");
});
