import { clickApply } from "../stand.ts";
import { expect, test, type Unit } from "./goal.ts";

// Цель пользователя: «дополнительный модуль на сервере не работает — понять почему и сделать, чтобы заработал» (F381).
// Итог на сервере: плагин включён, и сервер говорит, что он работает.

interface Condition {
  type: string;
  status: string;
  reason?: string;
  fields?: string[];
}
const ready = (u: Unit) =>
  (u.status as { conditions?: Condition[] } | null | undefined)?.conditions?.find((c) => c.type === "Ready");

test("плагин сервера не запустился: найти причину, исправить, плагин работает", async ({ page, api, go }) => {
  await api.need("patchUnit", "createOperation");
  const kinds = (await api.kinds()).filter((k) => (k as { origin?: { plugin?: string } }).origin?.plugin);
  const plugins = (
    await Promise.all(kinds.map((k) => api.units(`kind=${encodeURIComponent(k.kind)}&limit=200`)))
  ).flat();
  // Причина — занятый порт: её исправляют в карточке самого плагина
  const broken = plugins.find((u) => {
    const said = ready(u);
    return said?.status === "false" && said.fields?.includes("/properties/port") && u.properties["enabled"] !== false;
  });
  api.absent(!broken, "нет включённого плагина, которому мешает занятый порт");
  if (!broken?.parentId) return;
  await api.keep(broken.uid, ["port"]);
  const server = await api.unit(broken.parentId);
  const taken = new Set(plugins.map((u) => Number(u.properties["port"])));
  let port = Number(broken.properties["port"]) + 10;
  while (taken.has(port)) port += 1;

  await go(`#node=${encodeURIComponent(server.uid)}`);
  const main = page.getByRole("main");
  await page.getByRole("button", { name: "Плагины", exact: true }).click();
  const row = main.getByRole("row").filter({ has: page.getByRole("link", { name: broken.name, exact: true }) });
  await expect(row).toContainText("Не работает");
  await row.getByRole("link").click();
  await main.getByRole("button", { name: /^К полю «/ }).click();
  await expect(main.getByLabel("Порт", { exact: true })).toBeFocused();
  await main.getByLabel("Порт", { exact: true }).fill(String(port));
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));

  await expect
    .poll(async () => ready(await api.unit(broken.uid))?.status, { message: "сервер говорит, что плагин работает" })
    .toBe("true");
  const now = await api.unit(broken.uid);
  expect(now.properties["port"]).toBe(port);
  expect(now.properties["enabled"]).not.toBe(false);
  await expect(main.getByText("Включён · работает")).toBeVisible();
});
