import { expect, test } from "../stand.ts";

// Виды без своих событий поднимают «другое»: вкладка «Автоматизация» создаёт для них правило, как мастер
test.use({ ui: "new" });
const CAMERA = "30000041-0000-4000-8000-000000000000";

interface Unit {
  uid: string;
  name: string;
}
interface Rule {
  triggers: { event?: string; match?: Record<string, unknown> }[];
}
const read = async <T>(url: string) => ((await (await fetch(url)).json()) as { items: T[] }).items;

const EVENT = {
  wrongDirection: "Детектор: движение в запрещённом направлении VI",
  stoppedObject: "Детектор остановившегося объекта",
};
for (const [analyticsKind, event] of Object.entries(EVENT))
  test(`вкладка «Автоматизация»: правило для вида ${analyticsKind}`, async ({ page, openApp, stand }) => {
    await openApp(`#node=${CAMERA}`);
    const name = "Проверка события";
    const res = await fetch(`${stand.url}/units`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({
        items: [
          { kind: "det", parentId: CAMERA, name, properties: { detectorKind: "other", analyticsKind, enabled: true } },
        ],
      }),
    });
    expect(res.ok, await res.clone().text()).toBe(true);
    let uid = "";
    await expect
      .poll(async () => {
        uid = (await read<Unit>(`${stand.url}/units?parentId=${CAMERA}`)).find((u) => u.name === name)?.uid ?? "";
        return uid;
      })
      .not.toBe("");
    await page.goto(`${page.url().split("#")[0] ?? ""}#node=${uid}`);
    await page
      .locator(".dw-ptabs")
      .getByRole("tab", { name: /^Автоматизация/ })
      .click();
    await expect(page.getByRole("button", { name: "Записывать видео при срабатывании", exact: true })).toBeEnabled();
    await expect(page.getByText("не поднимает событий")).toHaveCount(0);
    // Правило выключает камеру: оно среди правил камеры, а не с меткой «этот детектор»
    await expect(page.getByRole("heading", { name: "Правила камеры «Запасной вход» (5)" })).toBeVisible();
    await expect(page.locator(".drl-list li", { hasText: "Обслуживание — выключить камеры входа" })).toContainText(
      "камера «Запасной вход»",
    );
    await expect(page.getByText("этот детектор", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Записывать видео при срабатывании", exact: true }).click();
    await page.getByRole("button", { name: /^Показать план/ }).click();
    await page.getByRole("button", { name: /^Применить \(/ }).click();
    // Правило на сервере слушает «другое» от этого детектора
    await expect
      .poll(async () =>
        (await read<Rule>(`${stand.url}/rules`))
          .flatMap((r) => r.triggers)
          .filter((x) => x.match?.["detector"] === uid)
          .map((x) => x.event),
      )
      .toEqual(["other"]);
    // Правило называет событие видом детектора: на карточке камеры и в «Автоматизации»
    await page.getByRole("button", { name: "Изменить в «Автоматизации»" }).click();
    // «Детектор: другой вид» остаётся только пунктом в списке событий
    await expect(page.getByText(/^Если детектор/)).toContainText(new RegExp(`${event} · Запасной вход · ${name}`, "i"));
    await page.goto(`${page.url().split("#")[0] ?? ""}#node=${CAMERA}&tab=view`);
    await expect(page.locator(".rl-uses li", { hasText: name })).toContainText(`${event} · ${name}`);
  });

test("вкладка «Автоматизация»: со своим правилом список — «Другие правила», сумма сходится со счётчиком", async ({
  page,
  openApp,
}) => {
  await openApp("#node=30000016-0000-4000-8000-000000000000");
  const tab = page.locator(".dw-ptabs").getByRole("tab", { name: /^Автоматизация/ });
  await tab.click();
  await expect(tab).toContainText("2");
  await expect(page.locator(".drl-list").getByRole("heading")).toHaveText("Правила (2)");
  await page.getByRole("button", { name: "Записывать видео при срабатывании", exact: true }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page.getByRole("button", { name: /^Применить \(/ }).click();
  // Своё правило — в блоке ниже, остальные — в списке
  await expect(tab).toContainText("3");
  await expect(page.locator(".drl-list").getByRole("heading")).toHaveText("Другие правила (2)");
});
