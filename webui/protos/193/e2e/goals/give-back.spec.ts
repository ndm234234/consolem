import { expect, test, type Unit } from "./goal.ts";

// Цель пользователя: «сохранилась только половина правок — вернуть систему как было, а правки не набирать заново»
// (F374). Итог: на сервере у обеих камер прежние имена, в плане ждут обе правки.

test("часть правок не прошла: вернуть всё как было и сохранить правки", async ({ page, api, go }) => {
  await api.need("patchUnit", "createOperation", "revertOperation");
  // Сервер без связи правку камеры не примет
  const servers = await api.units("kind=server&limit=200");
  const isOn = (u: Unit, link: string) =>
    servers.find((s) => s.uid === u.properties["serverId"])?.status?.link === link;
  const near = await api.pick("camera", (u) => isOn(u, "online") && !u.denied?.length && !u.writable);
  const far = await api.pick("camera", (u) => isOn(u, "offline") && !u.denied?.length && !u.writable);
  const edits = [
    { cam: near, name: api.mark("Камера") },
    { cam: far, name: api.mark("Камера") },
  ];
  await go();
  for (const { cam, name } of edits) {
    await api.keep(cam.uid);
    await page.evaluate(`location.hash = "#node=${encodeURIComponent(cam.uid)}&tab=gen"`);
    const field = page.getByRole("main").getByLabel("Имя", { exact: true });
    await expect(field).toHaveValue(cam.name);
    await field.fill(name);
  }
  await page.getByRole("button", { name: "Показать все правки" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить (всё )?\([1-9]/ })
    .click();

  const report = page.getByRole("dialog", { name: /^Отчёт/ });
  await expect(report).toHaveAccessibleName(/применено 1 · не удалось 1$/);
  expect((await api.unit(near.uid)).name, "половина правок уже на сервере").toBe(edits[0]?.name);
  await report.getByRole("button", { name: "Вернуть выполненное (1)" }).click();
  await expect(report).toHaveCount(0);

  // Система — как до правок
  for (const { cam } of edits) expect((await api.unit(cam.uid)).name).toBe(cam.name);
  // Обе правки ждут в плане
  await page.getByRole("button", { name: "Показать все правки" }).click();
  for (const { name } of edits) await expect(page.getByRole("dialog")).toContainText(name);
});
