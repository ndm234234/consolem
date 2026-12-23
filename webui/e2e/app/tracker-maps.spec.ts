import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Мультикамерный трекер с картами (старая консоль 58c68440, прототип 148): блок «Карты», таблица «Источники»
// с состояниями и подсказками; снятая карта убирает источники её камер
const TRACKER = "30000335-0000-4000-8000-000000000000";

const card = (page: Page, title: string) =>
  page.locator("main .card").filter({ has: page.locator(".ch", { hasText: new RegExp(`^${title}`) }) });

test("трекер: карты с галочками, источники с состояниями", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}&tab=gen`);
  const maps = card(page, "Карты");
  await expect(maps.locator(".ch")).toContainText("Выбрано: 2 из 3");
  await expect(
    maps.getByText("Трекер показывает треки на выбранных картах. Карты рисуют в клиенте мониторинга."),
  ).toBeVisible();
  await expect(maps.getByRole("checkbox", { name: "Парковка" })).toBeChecked();
  await expect(maps.getByRole("checkbox", { name: "План 1 этажа" })).toBeChecked();
  await expect(maps.getByRole("checkbox", { name: "Склад" })).not.toBeChecked();
  await expect(maps.getByRole("row", { name: /План 1 этажа/ })).toContainText("4 камеры");
  await expect(maps.getByRole("row", { name: /Парковка/ })).toContainText("нет камер");
  // Поле «Карты» общая форма не показывает: его рисует блок «Карты»
  await expect(page.locator("main").getByText("План 1 этажа, Парковка")).toHaveCount(0);

  const src = card(page, "Источники");
  await expect(src.locator(".ch")).toContainText("Выбрано: 3");
  const row = (text: RegExp) => src.getByRole("row").filter({ hasText: text });
  await expect(row(/Парковка/)).toContainText("На карте нет камер");
  await expect(row(/Нейросетевой трекер/)).toContainText("Работает");
  await expect(row(/Лица TV/)).toContainText("Камера на карте не откалибрована");
  await expect(row(/Лица VA/)).toContainText("Детектор не выбран");
  await expect(row(/Склад офиса/)).toContainText("Нет детекторов с распознаванием");
  await expect(row(/Трекер объектов/)).toContainText("У детектора выключено распознавание");
  await expect(row(/Лица TV/).locator("[data-tip]")).toHaveAttribute(
    "data-tip",
    "Откалибровать камеру на карте в клиенте мониторинга. Без калибровки трекер не кладёт трек на карту.",
  );

  await test.step("отметить детектор — источник в черновике", async () => {
    await src.getByRole("checkbox", { name: "Лица VA" }).check();
    await expect(src.locator(".ch")).toContainText("Выбрано: 4");
    await expect(row(/Лица VA/)).toContainText("Работает");
  });

  await test.step("поиск по таблице", async () => {
    await src.getByPlaceholder("Карта, камера или детектор…").fill("Лица");
    await expect(src.getByRole("row")).toHaveCount(3);
    await src.getByPlaceholder("Карта, камера или детектор…").fill("");
  });

  await test.step("снять карту — источники её камер уходят", async () => {
    await maps.getByRole("checkbox", { name: "План 1 этажа" }).uncheck();
    await expect(page.getByText("Консоль убрала источники, камер которых нет на выбранных картах: 4")).toBeVisible();
    await expect(maps.locator(".ch")).toContainText("Выбрано: 1 из 3");
    await expect(src.locator(".ch")).toContainText("Выбрано: 0");
  });

  await test.step("применить — карты и источники уходят на сервер", async () => {
    await page.getByRole("button", { name: "Показать план (2)" }).click();
    await expect(page.getByText("План: «Трекер здания», 2 изменения")).toBeVisible();
    await expect(page.getByRole("row", { name: /Карты\s+План 1 этажа, Парковка\s+Парковка/ })).toBeVisible();
    await expect(
      page.getByRole("row", { name: /Источники\s+Трекер объектов, Лица TV, Нейросетевой трекер\s+—/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Применить (2)" }).click();
    const saved = async () => {
      const res = await page.request.get(`${new URL(page.url()).origin}/units/${TRACKER}`);
      return ((await res.json()) as { properties: Record<string, unknown> }).properties;
    };
    await expect.poll(saved).toMatchObject({ mapIds: ["30000401-0000-4000-8000-000000000000"], sources: [] });
  });
});

test("трекер: источник, которого нет на сервере, — у галочки есть имя, её можно снять", async ({ page, openApp }) => {
  const gone = "30000043-0072-4000-8000-000000000099";
  await page.route(`**/units/${TRACKER}`, async (route) => {
    const res = await route.fetch();
    const unit = (await res.json()) as { properties: { sources: string[] } };
    unit.properties.sources.push(gone);
    await route.fulfill({ response: res, json: unit });
  });
  await openApp(`#node=${TRACKER}&tab=gen`);
  const src = card(page, "Источники");
  const row = src.getByRole("row").filter({ hasText: "Детектор не найден" });
  await expect(src.locator(".ch")).toContainText("Выбрано: 4");
  // Не uncheck: строка уходит вместе с галочкой, и проверить её уже нельзя
  await row.getByRole("checkbox", { name: "Детектор", exact: true }).click();
  await expect(src.locator(".ch")).toContainText("Выбрано: 3");
  await expect(row).toHaveCount(0);
});

test("детектор лиц: «Биометрические данные» в разделе «Распознавание лиц»", async ({ page, openApp }) => {
  // Лица TV на камере «Переговорная»
  await openApp(`#node=30000043-0072-4000-8000-000000000003`);
  const bio = page.locator("label").filter({ hasText: "Биометрические данные" }).getByRole("switch");
  await expect(bio).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByText(
      "Детектор собирает признаки лиц для поиска лиц и для мультикамерного трекера. Выключить, чтобы не собирать биометрию.",
    ),
  ).toBeVisible();
  await bio.click();
  await expect(bio).toHaveAttribute("aria-checked", "false");
});

test("срез «Детекторы»: группа «Входы» — датчики камер и каналов", async ({ page, openApp }) => {
  await openApp(`#node=${TRACKER}&tab=gen&slice=det`);
  const tree = page.getByRole("complementary");
  const group = tree.getByText("Входы", { exact: true });
  const row = tree.getByRole("treeitem", { name: /Входы$/ });
  // Группа стоит ниже детекторов, а список рисует только видимые строки: прокрутить до неё
  await tree.hover();
  // Щелчок — в том же повторе: строки дочитываются после прокрутки и сдвигают группу. Раскрытую не щёлкаем: щелчок,
  // который сработал, но не уложился в срок, повтор иначе отменял — группа сворачивалась
  await expect(async () => {
    if (!(await group.isVisible())) await page.mouse.wheel(0, 400);
    if ((await row.getAttribute("aria-expanded", { timeout: 500 })) !== "true") await group.click({ timeout: 500 });
    await expect(row).toHaveAttribute("aria-expanded", "true", { timeout: 500 });
  }).toPass();
  // Строка — камера или канал и датчик, по имени камеры
  const door = tree.getByText("Главный вход · Датчик двери");
  await expect(door).toBeVisible();
  await expect(tree.getByText("Блок входов 1 · Ворота склада")).toBeVisible();
  await door.click();
  await expect(page.locator("main").getByRole("button", { name: "Главный вход" })).toBeVisible();
});
