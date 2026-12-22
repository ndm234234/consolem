import type { Page } from "@playwright/test";
import { expect, test, type Options } from "../stand.ts";

// Зоны других видов (старая консоль 448bf7ab, прототип 150): позы и остановившийся объект — зоны и исключения,
// драка — один прямоугольник, нейроклассификатор — прямоугольники и многоугольники, запрещённое направление —
// линия с направлением и область
const det = (n: string) => `30000013-00${n}-4000-8000-000000000002`;
const POSE = det("80");
const FIGHT = det("81");
const PRESENCE = det("82");
const WRONG = det("84");

const panel = (page: Page) => page.locator("#dwRight");
const saved = async (page: Page, uid: string) => {
  const res = await page.request.get(`${new URL(page.url()).origin}/units/${uid}`);
  return ((await res.json()) as { properties: Record<string, unknown> }).properties;
};
/** Провести мышью по кадру; точки — доли кадра. */
async function drag(page: Page, ui: Options["ui"], from: readonly [number, number], to: readonly [number, number]) {
  // Старая консоль дочитывает детекторы в фоне и перерисовывает карточку: рисование на кадре обрывается
  // (docs/react-plan.md, раздел 10). Перечень дочитан — у числа в срезе нет плюса: «Детекторы 36+» → «Детекторы 36»
  if (ui === "old") await expect(page.getByRole("button", { name: /^Детекторы \d+$/ })).toBeVisible();
  // boundingBox не ждёт: после «Нарисовать линию» кадр старой консоли появляется не сразу
  const stage = page.locator(".dw-stage, .lf-wrap").first();
  await stage.waitFor();
  const box = await stage.boundingBox();
  if (!box) throw new Error("кадра нет");
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 5 });
  await page.mouse.up();
}

test("позы: зоны и исключения на кадре", async ({ page, openApp }) => {
  await openApp(`#node=${POSE}`);
  const p = panel(page);
  await expect(p.getByText("Зоны детектирования", { exact: true })).toBeVisible();
  await expect(p.getByText("Зона 1", { exact: true })).toBeVisible();
  await expect(p.getByText("Исключение 1", { exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "Зона", exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "Исключение", exact: true })).toBeVisible();
  await expect(page.getByText("Для этого вида превью нет.")).toHaveCount(0);
  // В списке детекторов камеры — зоны словами
  await page.getByText("Детекторы камеры «Главный вход»").click();
  await page.getByPlaceholder("Имя или тип детектора…").fill("Детектор поз");
  await expect(page.getByText("Детектор поз · серверный · Зона и 1 исключение", { exact: false })).toBeVisible();
  await page.getByPlaceholder("Имя или тип детектора…").fill("Детектор драки");
  await expect(page.getByText("Детектор драки · серверный · Область", { exact: false })).toBeVisible();
});

test("драка: один прямоугольник, углы полями, план и запись", async ({ page, openApp }) => {
  await openApp(`#node=${FIGHT}`);
  const p = panel(page);
  await expect(p.getByText("Область детектирования", { exact: true })).toBeVisible();
  await expect(p.getByText("прямоугольник · детектор смотрит")).toBeVisible();
  // Единственная область раскрыта сразу: поля углов видны
  await expect(p.getByText("Левый верхний угол")).toBeVisible();
  await expect(p.getByText("Правый нижний угол")).toBeVisible();
  await expect(p.getByRole("button", { name: "Нарисовать область заново" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Зона", exact: true })).toHaveCount(0);
  await p.getByLabel("Левый верхний угол: X").fill("20");
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await expect(page.getByText("Область 1: другие точки")).toBeVisible();
  await page
    .getByRole("button", { name: /^Применить/ })
    .last()
    .click();
  await expect
    .poll(async () => (await saved(page, FIGHT))["zone"])
    .toMatchObject({
      shape: "rect",
      points: [
        [0.2, 0.25],
        [0.85, 0.9],
      ],
    });
});

test("нейроклассификатор: прямоугольник или многоугольник на выбор", async ({ page, openApp, ui }) => {
  await openApp(`#node=${PRESENCE}`);
  const p = panel(page);
  await expect(p.getByText("Области детектирования", { exact: true })).toBeVisible();
  await expect(p.getByText("Областей нет: детектор разбирает весь кадр.")).toBeVisible();
  await expect(p.getByRole("button", { name: "Прямоугольник" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Многоугольник" })).toBeVisible();
  await expect(
    p.getByText(
      "Прямоугольник: детектор разбирает только его. Многоугольник: детектор разбирает весь кадр, а часть вне многоугольников закрашивает чёрным.",
    ),
  ).toBeVisible();
  await p.getByRole("button", { name: "Прямоугольник" }).click();
  await drag(page, ui, [0.2, 0.2], [0.5, 0.6]);
  await expect(p.getByText("Область 1", { exact: true })).toBeVisible();
  await expect(p.getByText("прямоугольник · детектор смотрит")).toBeVisible();
  await expect(p.getByText("Левый верхний угол")).toBeVisible();
});

test("запрещённое направление: линия, направление словами, область", async ({ page, openApp, ui }) => {
  await openApp(`#node=${WRONG}`);
  const p = panel(page);
  await expect(p.getByText("Линия и область", { exact: true })).toBeVisible();
  await expect(p.getByText("Линия не нарисована: детектор не сработает.", { exact: false })).toBeVisible();
  await expect(p.getByText("Область не нарисована: детектор смотрит на весь кадр.")).toBeVisible();
  await expect(p.getByRole("button", { name: "В обе стороны" })).toBeVisible();
  await p.getByRole("button", { name: "Нарисовать линию" }).click();
  await drag(page, ui, [0.3, 0.5], [0.7, 0.5]);
  await expect(p.getByRole("button", { name: "Сверху вниз (A → B)" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Снизу вверх (B → A)" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Нарисовать линию заново" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Область", exact: true })).toBeVisible();
});

test("мастер: запрещённое направление — линия, направление и область", async ({ page, openApp, ui }) => {
  const CAMERA = "30000041-0000-4000-8000-000000000000";
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await page.getByRole("radio", { name: /^Движение в запрещённом направлении VI/ }).check();
  await page.getByRole("button", { name: "Далее" }).click();
  // Линию рисуют сразу; потом направление словами и область прямоугольником
  await drag(page, ui, [0.3, 0.5], [0.7, 0.5]);
  await page.getByRole("button", { name: "Сверху вниз (A → B)" }).click();
  await page.getByRole("button", { name: "Прямоугольник" }).click();
  await drag(page, ui, [0.1, 0.1], [0.4, 0.4]);
  const create = page.getByRole("button", { name: "Создать 1 детектор" });
  for (let i = 0; i < 3 && !(await create.isVisible()); i++) await page.getByRole("button", { name: "Далее" }).click();
  await create.click();
  const made = async () => {
    const res = await page.request.get(`${new URL(page.url()).origin}/units?parentId=${CAMERA}`);
    const { items } = (await res.json()) as { items: { properties: Record<string, unknown> }[] };
    return items.find((u) => u.properties["analyticsKind"] === "wrongDirection")?.properties ?? {};
  };
  await expect.poll(made).toMatchObject({ zone: { shape: "line" }, direction: "ab", extraZones: [{ type: "in" }] });
  // Правило консоль создаёт после детектора: оно тоже в журнале записей
  await expect(page.getByText(/^Правило создано: «Движение в запрещённом направлении VI/)).toBeVisible();
});

test("мастер: запрещённое направление без линии — «нет линии», как у детектора линии", async ({
  page,
  openApp,
  ui,
}) => {
  const CAMERA = "30000041-0000-4000-8000-000000000000";
  await openApp(`#node=${CAMERA}&tab=det`);
  await page.getByRole("button", { name: "Детектор", exact: true }).click();
  await page.getByRole("radio", { name: /^Движение в запрещённом направлении VI/ }).check();
  await page.getByRole("button", { name: "Далее" }).click();
  const need = page.getByText("Детектору линии нужна линия. Без линии детектор не сработает.");
  await expect(need).toBeVisible();
  // Только область — линии всё ещё нет
  await page.getByRole("button", { name: "Прямоугольник" }).click();
  await drag(page, ui, [0.1, 0.1], [0.4, 0.4]);
  await expect(need).toBeVisible();
  await expect(page.locator(".dc-z-row").first()).toContainText("нет линии");
  const end = page.getByText("1 детектору нужна линия. Без линии детекторы не сработают.");
  for (let i = 0; i < 3 && !(await end.isVisible()); i++) await page.getByRole("button", { name: "Далее" }).click();
  await expect(end).toBeVisible();
  // Назад к зонам: линия снимает предупреждение
  await page
    .getByRole("button", { name: /Настройка/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Линия", exact: true }).click();
  await drag(page, ui, [0.3, 0.6], [0.7, 0.6]);
  await expect(need).toBeHidden();
  await expect(page.locator(".dc-z-row").first()).not.toContainText("нет линии");
});
