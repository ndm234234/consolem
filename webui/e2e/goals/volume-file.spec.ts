import { applyPlan, expect, test } from "./goal.ts";

// Цель пользователя: «пусть файл, в который пишется видео, называется по-моему» (проход за человека 2026-12-21).
// Размер цель не меняет: на чужом сервере уменьшение стёрло бы записи.

test("файл тома: переименовать", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const volume = await api.pick(
    "volume",
    (u) => u.properties["mode"] === "file" && u.status?.link !== "offline" && !u.writable && !u.denied?.length,
  );
  await api.keep(volume.uid, ["file"]);
  const name = api.mark("Файл");
  await go(`#node=${encodeURIComponent(volume.uid)}`);
  const field = page.getByRole("main").getByRole("textbox", { name: "Имя файла" });
  await field.fill(name);
  await field.press("Enter");
  expect(await applyPlan(page), "новое имя файла попало в план").toBe(true);
  await expect
    .poll(async () => (await api.unit(volume.uid)).properties["file"], { message: "имя файла на сервере" })
    .toBe(`${name}.afs`);
  // Остальное место тома прежнее
  const now = await api.unit(volume.uid);
  for (const key of ["disk", "dir", "mode", "sizeBytes"]) expect(now.properties[key], key).toBe(volume.properties[key]);
  await go(`#node=${encodeURIComponent(volume.uid)}`);
  await expect(field, "карточка показывает новое имя").toHaveValue(`${name}.afs`);
});
