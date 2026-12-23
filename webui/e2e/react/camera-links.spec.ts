import { expect, test } from "../stand.ts";

test.use({ ui: "new" });
// «Главный вход»: поворотная, есть потоки, детекторы и правила
const CAMERA = "30000013-0000-4000-8000-000000000000";

test("камера, «Просмотр»: область кадра — в заказ экспорта", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await page.getByRole("button", { name: "Область" }).click();
  const go = page.getByRole("button", { name: "Экспортировать область" });
  await expect(go).toBeDisabled();
  const box = await page.getByRole("group", { name: "Видео." }).boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + 100, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await go.click();
  const order = page.getByRole("main");
  await expect(order).toContainText("живое видео · область кадра «Главный вход»");
  await expect(order).toContainText("Область кадра выделена");
});

test("камера, «Просмотр»: поворот прямо на живом видео", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/ptz")) calls.push(r.method());
  });
  await page.getByRole("button", { name: "Смотреть", exact: true }).click();
  const zoom = page.getByRole("application", { name: /Кадр камеры/ }).getByRole("button", { name: "Приблизить" });
  await zoom.hover();
  await page.mouse.down();
  await expect(zoom).toHaveClass(/on/);
  await page.mouse.up();
  await expect(zoom).not.toHaveClass(/ on/);
  await expect.poll(() => calls).toEqual(["PUT", "DELETE"]);
});

test("камера, «Просмотр»: её правила, переход к правилу", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  const rules = page.getByRole("region", { name: /Правила автоматизации/ });
  await expect(rules).toContainText("событие «Детектор: движение»");
  await rules.getByRole("button", { name: "Охрана входа ночью" }).click();
  await expect(page.locator("main .hd")).toContainText("Охрана входа ночью");
});

test("камера, «Просмотр»: добавить к правилу и отменить", async ({ page, openApp }) => {
  // «Ворота №1»
  await openApp("#node=30000121-0000-4000-8000-000000000000&tab=view");
  const rules = page.getByRole("region", { name: /Правила автоматизации/ });
  await rules.getByRole("button", { name: "Добавить камеру к правилу…" }).click();
  const row = page.getByRole("dialog").locator("label", { hasText: "Охрана входа ночью" });
  await row.getByRole("radio").check();
  await page.getByRole("dialog").getByRole("button", { name: "Добавить", exact: true }).click();
  const added = rules.getByRole("button", { name: "Охрана входа ночью" });
  await expect(added).toBeVisible();
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(added).toBeHidden();
});

test("камера: новое правило — черновик, где камера уже стоит", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=view`);
  await page.getByRole("button", { name: "Создать правило" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Как запускается");
  await dialog.getByRole("button", { name: "Далее" }).click();
  await dialog.getByRole("button", { name: "Создать правило" }).click();
  // Имя складывается само, из события
  await expect(page.getByRole("heading", { name: /Главный вход: движение/ })).toBeVisible();
  await expect(page.locator("main")).toContainText("изменения — Создание");
});

test("камера, «Видео»: видео идёт, выбрать поток, живое под маской", async ({ page, browserName, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=vid`);
  // На машинах GitHub WebKit не соединяется сам с собой (учебный шлюз — в той же странице)
  test.skip(!!process.env["CI"] && browserName === "webkit", "видео в Safari на GitHub");
  await expect(page.getByText(/^Идёт · через/)).toBeVisible();
  const second = page.getByRole("radio", { name: /Второй/ });
  await second.click();
  await expect(second).toBeChecked();
  await expect(page.getByText(/^Идёт · через/)).toBeVisible();
  const mode = page.getByRole("group", { name: "Кадр", exact: true }).first();
  await expect(page.getByRole("button", { name: "Взять новый кадр" }).first()).toBeVisible();
  await expect(page.getByText(/Стоп-кадр · \d/).first()).toBeVisible();
  await mode.getByRole("button", { name: "Живое видео" }).click();
  await expect(mode.getByRole("button", { name: "Живое видео" })).toHaveAttribute("aria-pressed", "true");
});

test("камера: имена в «Доступе» ведут в «Права»; «Все параметры» и обратно", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=acc`);
  const roles = page.locator(".acc-tbl").last();
  const name = (await roles.locator("tbody .lk").first().textContent()) ?? "";
  await roles.locator("tbody .lk").first().click();
  await expect(page.locator("main")).toContainText(name);
  await page.goBack();
  await page.getByRole("button", { name: "Ещё" }).first().click();
  await page.getByRole("menuitem", { name: "Все параметры" }).click();
  await expect(page.getByText("Все параметры вида")).toBeVisible();
  await page.getByRole("button", { name: "Вернуться к настройке" }).click();
  await expect(page.getByRole("button", { name: "Архив", exact: true })).toBeVisible();
});

test("камера, «Архив»: новое расписание записи — отсюда же", async ({ page, openApp }) => {
  // «Погрузка» пишет по расписанию
  await openApp("#node=30000122-0000-4000-8000-000000000000&tab=rec");
  const select = page.getByLabel("Расписание записи");
  await select.selectOption({ label: "Новое расписание…" });
  await page.getByRole("dialog").getByRole("button", { name: "Создать", exact: true }).click();
  await expect(select.locator("option:checked")).toHaveText(/^Запись — Погрузка/);
  await page.getByRole("button", { name: "Открыть расписание →" }).click();
  await expect(page.locator("main")).toContainText("Запись — Погрузка");
});
