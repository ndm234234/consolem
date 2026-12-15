import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Контракт 0.86.0: сценарий запускает другой сценарий, поле задания берёт значение при запуске, обычное правило
// запускает сценарий. Экраны этого ещё не умеют (прототип 159): правка рядом не теряет и не запрещает
test.use({ ui: "new" });
const OUTER = "70000003-0000-4000-8000-000000000000";
const INNER = "70000005-0000-4000-8000-000000000000";
const PLAIN = "70000004-0000-4000-8000-000000000000";

const flow = (page: Page) => page.getByRole("region", { name: "Ход сценария", exact: true });
const stepsOf = async (url: string, id: string) =>
  ((await (await fetch(`${url}/rules/${id}`)).json()) as { steps: unknown[] }).steps;

for (const [what, id] of [
  ["вложенный сценарий", OUTER],
  ["поле из запуска", INNER],
] as const)
  test(`${what}: соседний пункт добавляют, прежние шаги целы`, async ({ page, openApp, stand }) => {
    await openApp(`#rule=${id}`, "agents");
    const was = await stepsOf(stand.url, id);
    await flow(page)
      .getByRole("combobox", { name: /^Добавить/ })
      .last()
      .selectOption({ label: "Написать код" });
    await page.getByRole("button", { name: /^Показать план/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^Применить/ }).click();
    await expect(dialog).toHaveCount(0);
    expect(await stepsOf(stand.url, id)).toEqual([...was, { control: "runWork", kind: "work-step-write" }]);
  });

test("обычное правило, которое запускает сценарий, открывается", async ({ page, openApp }) => {
  await openApp(`#rule=${PLAIN}`, "agents");
  await expect(page.getByText(/Разбор сбоя/).first()).toBeVisible();
});
