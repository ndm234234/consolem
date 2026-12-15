import { expect, test } from "../stand.ts";

// api/ACCEPTANCE.md, раздел 1
test("П-01. Данные приходят с сервера", async ({ page, openApp, stand, ui }) => {
  await openApp();
  const found = await fetch(`${stand.url}/units?kind=camera&q=${encodeURIComponent("Главный вход")}`);
  const { items } = (await found.json()) as { items: { uid: string; name: string; properties: { ip: string } }[] };
  const camera = items.find((u) => u.name === "Главный вход");
  if (!camera) throw new Error("В наборе нет камеры «Главный вход»");
  expect(camera.uid).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);

  const main = page.getByRole("main");
  // В старой блок показывает текст до «Изменить», в новой поля открыты сразу
  const shows = async (term: string, value: string) => {
    if (ui === "new") return expect(main.getByLabel(new RegExp(`^${term}$`)).first()).toHaveValue(value);
    const cell = main
      .getByRole("term")
      .filter({ hasText: new RegExp(`^${term}( и порт)?$`) })
      .locator("+ dd");
    await expect(cell).toContainText(value);
  };
  await test.step("камера открывается из дерева", async () => {
    await page.getByPlaceholder("Имя, IP, раздел, настройка…").fill("Главный вход");
    await page.getByText("1. Главный вход", { exact: true }).first().click();
    await main.getByRole("button", { name: "Подключение", exact: true }).click();
    await shows("Имя", "Главный вход");
    await shows("IP(-адрес)?", camera.properties.ip);
  });
  await test.step("id — UUID из набора: прямая ссылка открывает ту же камеру", async () => {
    await openApp(`?again#node=${camera.uid}`);
    await shows("Имя", "Главный вход");
  });
});
