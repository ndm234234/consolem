import { expect, test } from "../stand.ts";

// Сценарий задачи (контракт 0.85.0): консоль показывает шаги и ход, но пока не правит их (экран — прототип 159)
test.use({ ui: "new" });
const SCENARIO = "70000002-0000-4000-8000-000000000000";

test("сценарий задачи: своя группа, шаги только для просмотра, без ручного запуска, ход — словами", async ({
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
  // Глубина сценария больше двух, шаги и ветки видны все, полей у них нет
  const round = page.getByRole("group", { name: "в каждом раунде" });
  await expect(round.getByRole("group", { name: "если результат отклонён" })).toContainText("Шаг «Написать код»");
  await expect(round.getByRole("group", { name: "если работа не продвигается" })).toContainText(
    "Начать следующий раунд",
  );
  await expect(page.getByRole("group", { name: "если раунды закончились" })).toContainText("Шаг «Разобрать затык»");
  await expect(round.getByRole("combobox")).toHaveCount(0);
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
