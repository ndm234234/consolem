import { applyPlan, expect, skipCountdown, test, type Unit } from "./goal.ts";

// Цель пользователя: «папка больше не нужна, а папка внутри неё нужна» (прототип 194). Сервер удаляет папку вместе с
// вложенными: пока перенос ждёт в плане, консоль удалить не даёт. Итог на сервере: прежней папки нет, вложенная — в
// корне домена.
test("вынести вложенную папку и удалить прежнюю", async ({ page, api, go }) => {
  await api.need("createUnits", "moveUnit", "deleteObjects");
  const { domainId } = await api.pick("folder", (u) => !!u.domainId);
  const folders = () => api.units(`kind=folder&domainId=${encodeURIComponent(domainId ?? "")}&limit=1000`);
  await api.removeNew(
    "свои папки",
    folders,
    (u) => u.uid,
    (u) => u.name.includes(api.tag),
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );
  const create = async (name: string, parentId: string | null) => {
    const { done } = await api.send<{ done?: { units?: Unit[] }[] }>("POST", "/units", {
      idempotencyKey: crypto.randomUUID(),
      items: [{ kind: "folder", name, domainId, ...(parentId && { parentId }), properties: {} }],
    });
    const unit = done?.[0]?.units?.[0];
    if (!unit) throw new Error(`папка «${name}» не создана`);
    return unit;
  };
  const outer = await create(api.mark("Лишняя"), null);
  const inner = await create(api.mark("Нужная"), outer.uid);

  await page.clock.install();
  await go(`#node=${encodeURIComponent(inner.uid)}`);
  const row = (name: string) => page.getByRole("treeitem").filter({ hasText: name }).first();
  const remove = async () => {
    await row(outer.name).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Удалить папку" }).click();
  };
  const dialog = page.getByRole("dialog");

  // 1. Вложенную — в корень домена: перенос ждёт в плане
  await row(inner.name).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Переместить папку…" }).click();
  await dialog.getByText(/^В корень домена/).click();

  // 2. Прежняя на вид пуста, но удалить её нельзя: консоль говорит, что сделать сначала
  await remove();
  await expect(dialog).toContainText("Сначала применить план");
  await expect(dialog).toContainText(inner.name);
  await dialog.getByRole("button", { name: "Закрыть" }).last().click();
  await row(inner.name).click();
  expect(await applyPlan(page), "перенос попал в план").toBe(true);
  await expect.poll(async () => (await api.unit(inner.uid)).parentId, { message: "папка в корне домена" }).toBeNull();

  // 3. Теперь прежнюю можно удалить
  await remove();
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await skipCountdown(page);
  await expect
    .poll(async () => (await folders()).filter((u) => u.name.includes(api.tag)).map((u) => u.uid), {
      message: "осталась только нужная папка",
    })
    .toEqual([inner.uid]);
});
