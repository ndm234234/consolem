import { applyPlan, expect, test } from "./goal.ts";

// Цель пользователя: «хочу узнать, какие камеры сервера никуда не записываются, и сделать так, чтобы они записывались;
// а ещё одна камера пусть пишет сразу в два места» (проход за человека, прототип 183). Итог — у каждой камеры на сервере.

interface Extra {
  archiveId: string;
  recordMode: string;
  retentionDays?: number;
}
const PROPS = ["archiveId", "recordMode", "extraArchives"];

test("камеры сервера, которые не пишут, начинают писать; ещё одна пишет в два хранилища", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const cameras = await api.units("implements=vms.camera/1&limit=200");
  const archives = await api.units("implements=vms.archive/1&limit=200");
  const extra = (p: Record<string, unknown>) => (p["extraArchives"] as Extra[] | undefined) ?? [];
  const off = (u: { properties: Record<string, unknown> }) => !u.properties["archiveId"] && !extra(u.properties).length;
  // Сервер, у которого есть камера без записи, своё хранилище с пишущей камерой и сетевое хранилище домена
  const found = cameras
    .filter((u) => !off(u) && u.properties["recordMode"] === "always" && !extra(u.properties).length)
    .flatMap((writer) => {
      const server = writer.properties["serverId"];
      const idle = cameras.filter((u) => u.properties["serverId"] === server && off(u));
      const home = archives.find((a) => a.uid === writer.properties["archiveId"] && a.parentId === server);
      const net = archives.find(
        (a) => a.parentId === null && a.domainId === writer.domainId && a.properties["admits"] !== false,
      );
      return typeof server === "string" && idle.length && home && net ? [{ writer, server, idle, home, net }] : [];
    })[0];
  api.absent(!found, "нет сервера с камерой без записи, своим хранилищем и сетевым хранилищем домена");
  if (!found) return;
  const { writer, server, idle, home, net } = found;
  for (const u of [...idle, writer]) await api.keep(u.uid, PROPS);

  await go(`#node=${encodeURIComponent(server)}&tab=disk`);
  await page.getByRole("button", { name: /^Не пишут/ }).click();
  await expect(page.locator(".srv-cam")).toHaveCount(idle.length);
  await page.getByRole("columnheader").getByRole("checkbox").check();
  await page.locator(".lan-sel").getByLabel("Хранилище", { exact: true }).selectOption(home.uid);

  await page.getByRole("group", { name: "Показать камеры" }).getByRole("button", { name: /^Все/ }).click();
  const main = page.getByRole("main");
  await main.getByPlaceholder("Имя, IP, MAC, производитель, модель…").fill(writer.name);
  await main.getByRole("button", { name: `Добавить хранилище: ${writer.name}`, exact: true }).click();
  await main
    .getByRole("combobox", { name: `Добавить хранилище: ${writer.name}`, exact: true })
    .selectOption({ label: net.name });
  await main.getByLabel(`Срок в «${net.name}», дней: ${writer.name}`, { exact: true }).fill("10");
  await page.keyboard.press("Tab");
  expect(await applyPlan(page), "правки попали в план").toBe(true);

  for (const u of idle)
    await expect
      .poll(async () => (await api.unit(u.uid)).properties, { message: `«${u.name}» пишет` })
      .toMatchObject({ archiveId: home.uid, recordMode: "always" });
  await expect
    .poll(async () => (await api.unit(writer.uid)).properties, { message: `«${writer.name}» пишет в два хранилища` })
    .toMatchObject({
      archiveId: writer.properties["archiveId"],
      recordMode: "always",
      extraArchives: [{ archiveId: net.uid, recordMode: "always", retentionDays: 10 }],
    });
});
