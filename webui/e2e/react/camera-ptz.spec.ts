import { expect, skipCountdown, test } from "../stand.ts";

test.use({ ui: "new" });
const CAMERA = "30000013-0000-4000-8000-000000000000";
const PLAIN = "30000121-0000-4000-8000-000000000000";

interface Preset {
  n: number;
  name: string;
}
interface Tour {
  name: string;
  steps: unknown[];
}
const props = async (url: string) =>
  ((await (await fetch(`${url}/units/${CAMERA}`)).json()) as { properties: Record<string, unknown> }).properties;

test("поворот: держат стрелку — камера едет, отпустили — стоит", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/ptz")) calls.push(r.method());
  });
  await page.getByRole("button", { name: "Вправо", exact: true }).hover();
  await page.mouse.down();
  await expect(page.getByText("вправо · 50%")).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => calls).toEqual(["PUT", "DELETE"]);

  const frame = page.getByRole("application", { name: /Кадр камеры/ });
  await frame.hover();
  await page.mouse.down();
  await page.mouse.move(0, 0, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => calls.at(-1)).toBe("DELETE");
  expect(calls.length).toBeGreaterThan(3);
});

test("пресеты: запомнить, переименовать, удалить", async ({ page, openApp, stand }) => {
  await page.clock.install();
  await openApp(`#node=${CAMERA}&tab=ptz`);
  await page.getByLabel("Имя нового пресета").fill("Касса");
  await page.getByRole("button", { name: "Запомнить", exact: true }).click();
  await expect(page.getByLabel("Имя пресета 4")).toHaveValue("Касса");
  await page.getByLabel("Имя пресета 2").fill("Стоянка");
  await page.getByLabel("Имя пресета 2").press("Enter");
  await expect
    .poll(async () => ((await props(stand.url))["presets"] as Preset[]).map((p) => p.name))
    .toEqual(["Вход", "Стоянка", "Двор", "Касса"]);
  await page.getByRole("button", { name: "Удалить пресет 3" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Удалить" }).click();
  await expect(page.getByRole("button", { name: "Удалить пресет 3" })).toBeDisabled();
  await skipCountdown(page);
  await expect(page.getByLabel("Имя пресета 3")).toHaveCount(0);
});

test("тур: новый — через план; закрыть с правками — вопрос", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  await page.getByRole("tab", { name: /Туры/ }).click();
  await page.getByRole("button", { name: "Тур", exact: true }).click();
  await page.getByLabel("Имя тура").fill("Ночной");
  await page.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Отменить" }).click();
  await page.getByRole("button", { name: "Точка", exact: true }).click();
  await page.getByRole("button", { name: "Точку 3 выше" }).click();
  await page.locator(".cv-te").getByRole("button", { name: "Добавить в план" }).click();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  const tours = (await props(stand.url))["tours"] as Tour[];
  expect(tours.map((t) => [t.name, t.steps.length])).toEqual([
    ["Обход входа", 2],
    ["Ночной", 3],
  ]);
});

test("слежение: порядок — в план, обзорную камеру отвязать", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  const track = page.getByRole("region", { name: "Слежение Tag&Track Pro" });
  await track.getByLabel("Порядок слежения").selectOption("Автоматически");
  await track
    .getByRole("button", { name: /Отвязать обзорную камеру/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("1");
  await dialog.getByRole("button", { name: "Отвязать" }).click();
  await expect(track.getByText("привязка есть у 2 из 2")).toBeVisible();
  await page.getByRole("button", { name: "Показать план (1)" }).click();
  await dialog.getByRole("button", { name: "Применить (1)" }).click();
  await expect(page.getByText(/^Применено: .*: 1 изменение/)).toBeVisible();
  expect((await props(stand.url))["tagTrack"]).toMatchObject({ mode: "auto", overviews: [{}, {}] });
});

test("камера без поворота и выключенный PTZ", async ({ page, openApp }) => {
  await openApp(`#node=${PLAIN}&tab=ptz`);
  const device = page.getByRole("region", { name: "Поворотное устройство" });
  await expect(device.getByText("Камера не сообщает, что умеет поворачиваться.")).toBeVisible();
  await device.getByRole("button", { name: "Подключить поворотное устройство" }).click();
  await expect(device.getByRole("radio", { name: "Порт другого устройства" })).toBeChecked();
  await device.getByRole("button", { name: "Отменить" }).click();
  await openApp(`#node=${CAMERA}&tab=ptz`);
  await device.getByRole("button", { name: "Изменить" }).click();
  await device.getByRole("switch", { name: "Включить" }).click();
  await expect(page.getByText(/^PTZ выключен/)).toBeVisible();
  await expect(page.getByText("Скорость стрелок")).toHaveCount(0);
});

test("тур, вкладка и скорость: другая вкладка карточки их не теряет", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  const open = (name: string) => page.getByRole("button", { name, exact: true }).first().click();
  await page.getByRole("slider", { name: /Скорость стрелок/ }).fill("8");
  await page.getByRole("tab", { name: /Туры/ }).click();
  await page.getByRole("button", { name: "Тур", exact: true }).click();
  await page.getByLabel("Имя тура").fill("Ночной");
  await open("Видео");
  await expect(page.getByLabel("Имя тура")).toHaveCount(0);
  await open("PTZ");
  await expect(page.getByLabel("Имя тура")).toHaveValue("Ночной");
  await page.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).click();
  await expect(page.getByRole("tab", { name: /Туры/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("slider", { name: /Скорость стрелок/ })).toHaveValue("8");
});

test("колесо при перетаскивании не обрывает поворот", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/ptz")) calls.push(r.method());
  });
  const box = await page.getByRole("application", { name: /Кадр камеры/ }).boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 4 });
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  await page.mouse.wheel(0, 100);
  // Колесо остановило бы камеру через треть секунды
  await page.waitForTimeout(800);
  expect(calls).not.toContain("DELETE");
  await page.mouse.up();
  await expect.poll(() => calls.at(-1)).toBe("DELETE");
});

test("поворотное устройство: вернули прежнее — правок нет", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=ptz`);
  const device = page.getByRole("region", { name: "Поворотное устройство" });
  const plan = page.getByRole("button", { name: /^Показать план/ });
  await device.getByRole("button", { name: "Изменить" }).click();
  await device.getByRole("radio", { name: "Порт другого устройства" }).check();
  const address = device.getByLabel("Адрес", { exact: true });
  for (const [typed, kept] of [
    ["300", "255"],
    ["-5", "0"],
    ["1", "1"],
  ] as const) {
    await address.fill(typed);
    await address.press("Tab");
    await expect(address).toHaveValue(kept);
  }
  await expect(plan).toBeVisible();
  await device.getByRole("radio", { name: "Сама камера (ONVIF)" }).check();
  await expect(plan).toBeHidden();
  await device.getByRole("switch", { name: "Включить" }).click();
  await plan.click();
  await expect(page.getByRole("dialog")).toContainText("Включить PTZ");
  await page.getByRole("dialog").getByRole("button", { name: "Назад" }).click();
  await device.getByRole("switch", { name: "Включить" }).click();
  await expect(plan).toBeHidden();
});
