import { applyPlan, expect, test } from "./goal.ts";

// Цель пользователя: «камера пишет в то же хранилище только тогда, когда происходит событие, которое я сам задам»
// (проход за человека, прототип 183). Итог — вся цепочка на сервере: режим камеры и правило, которое пишет её в хранилище.

interface Rule {
  id: string;
  version: string;
  enabled: boolean;
  start: string;
  serverId: string | null;
  steps: { action?: string; params?: Record<string, unknown>; target?: { include: { uid?: string }[] } }[];
}

test("камера пишет только по своему правилу и в своё хранилище", async ({ page, api, go }) => {
  await api.need("patchUnit", "listRules", "createRule", "deleteObjects");
  const archives = await api.units("implements=vms.archive/1&limit=200");
  const first = (await api.units("implements=vms.server/1&limit=200")).find((s) => s.properties["allocated"] !== false);
  const fit = (await api.units("implements=vms.camera/1&limit=200")).filter(
    (u) =>
      typeof u.properties["serverId"] === "string" &&
      u.properties["recordMode"] === "always" &&
      !(u.properties["extraArchives"] as unknown[] | undefined)?.length &&
      archives.some((a) => a.uid === u.properties["archiveId"] && a.parentId === u.properties["serverId"]),
  );
  // Камера не первого сервера, лучше из другого домена: правило должно встать на её сервер, а не на первый
  const cam =
    fit.find((u) => u.domainId !== first?.domainId) ??
    fit.find((u) => u.properties["serverId"] !== first?.uid) ??
    fit[0];
  api.absent(!cam, "нет камеры, которая всегда пишет в одно хранилище своего сервера");
  if (!cam) return;
  const home = archives.find((a) => a.uid === cam.properties["archiveId"]);
  const rules = async () => (await api.get<{ items: Rule[] }>("/rules")).items;
  const mine = (r: Rule) =>
    r.steps.some((s) => s.action === "record" && s.target?.include.some((x) => x.uid === cam.uid));
  await api.removeNew(
    "правила камеры",
    rules,
    (r) => r.id,
    mine,
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );
  await api.keep(cam.uid, ["recordMode"]);
  const before = new Set((await rules()).map((r) => r.id));

  await go(`#node=${encodeURIComponent(String(cam.properties["serverId"]))}&tab=disk`);
  const main = page.getByRole("main");
  await main.getByPlaceholder("Имя, IP, MAC, производитель, модель…").fill(cam.name);
  await main
    .getByRole("combobox", { name: `Режим записи в «${home?.name ?? ""}»: ${cam.name}`, exact: true })
    .selectOption({ label: "Только по правилу" });
  expect(await applyPlan(page), "режим записи попал в план").toBe(true);
  await expect.poll(async () => (await api.unit(cam.uid)).properties["recordMode"]).toBe("none");
  expect((await api.unit(cam.uid)).properties["archiveId"]).toBe(home?.uid);

  await main
    .locator(".srv-cam")
    .filter({ hasText: cam.name })
    .first()
    .getByRole("button", { name: "Создать правило" })
    .click();
  // Кнопкой оператора: событие для этой цели не нужно, важны камера и хранилище
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await wizard.getByRole("radio", { name: /^Вручную/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await expect(wizard).toHaveCount(0);
  expect(await applyPlan(page), "правило попало в план").toBe(true);
  await expect
    .poll(async () => (await rules()).filter((r) => !before.has(r.id) && mine(r)))
    .toMatchObject([
      {
        enabled: true,
        start: "manual",
        serverId: cam.properties["serverId"],
        steps: [{ action: "record", params: { archive: home?.uid } }],
      },
    ]);
});
