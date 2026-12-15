import { expect, test } from "../stand.ts";

// Сценарий задачи (контракт 0.85.0): список, без ручного запуска и ход запуска. Правка хода — scenario-flow.spec.ts
test.use({ ui: "new" });
const SCENARIO = "70000002-0000-4000-8000-000000000000";

test("сценарий задачи: своя группа, все ветки видны, без ручного запуска, ход — словами", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#opt=${encodeURIComponent(`rule|${SCENARIO}`)}`, "agents");
  const send = async (path: string, body: object) => {
    const headers = { "Content-Type": "application/json" };
    const res = await fetch(stand.url + path, { method: "POST", headers, body: JSON.stringify(body) });
    expect(res.ok, path).toBe(true);
  };
  const fires = async () =>
    (await (await fetch(`${stand.url}/rules/${SCENARIO}/fires?active=true`)).json()) as {
      items: { steps: { state: string; deviceId: string | null }[] }[];
    };
  const work = { kind: "work-task-codegen", params: { subject: "Фильтр" } };
  await send("/units", {
    items: [{ kind: "work.run", domainId: "orchestrator", name: "Фильтр", properties: work }],
    idempotencyKey: "scenario-view",
  });
  const waiting = (await fires()).items[0]?.steps.find((s) => s.state === "waiting");
  await send("/test/events", { type: "work.outcome", deviceId: waiting?.deviceId, outcome: "ok" });

  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(page.getByRole("group", { name: "Сценарии задач" })).toContainText("Код по спецификации");
  await page.getByRole("treeitem", { name: /Код по спецификации/ }).click();
  // Глубина сценария больше двух: видны все ветки
  const what = (n: string) => page.getByRole("combobox", { name: `Что делает пункт ${n}`, exact: true });
  await expect(what("2.1б.1").locator("option:checked")).toHaveText("Написать код");
  await expect(what("2.1в.1").locator("option:checked")).toHaveText("Разобрать затык");
  await expect(page.getByRole("combobox", { name: "Пункт 2.1в.1, исход «успех»" })).toHaveValue("continue");
  await expect(what("2к.1").locator("option:checked")).toHaveText("Разобрать затык");
  await expect(page.getByRole("button", { name: "Пробный запуск" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Запустить сейчас" })).toHaveCount(0);
  if (process.env["SHOT"]) await page.screenshot({ path: process.env["SHOT"] + "2.png", fullPage: true });

  await page.getByRole("tab", { name: /Запуски/ }).click();
  const fire = page.getByRole("row", { name: /По задаче/ });
  await expect(fire).toContainText("выполняется");
  await fire.click();
  await expect(page.getByText("раунд 1 из 3")).toBeVisible();
  if (process.env["SHOT"]) await page.screenshot({ path: process.env["SHOT"] + "3.png", fullPage: true });
});
