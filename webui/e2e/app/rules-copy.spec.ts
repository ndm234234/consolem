import type { Locator } from "@playwright/test";
import { expect, test } from "../stand.ts";
import { main, target, withRules } from "./rules-stand.ts";

// Автоматизация: оповещение о сбое копирования записей — «Кому» у push, «Создать правило о сбое»,
// кнопка выбора хранилища у событий копирования (942ffc49)
const OFF = "50000001-0000-4000-8000-000000000000";
const RES = "50000011-0000-4000-8000-000000000000";

test("копирование записей: «Кому» у push — роли и пользователи, «Создать правило о сбое» у применённого шага", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await withRules(
    page,
    stand.url,
    [
      {
        name: "Копия g2",
        start: "schedule",
        runAt: { days: [1, 2, 3, 4, 5, 6, 7], time: "02:00" },
        steps: [
          { type: "unitAction", action: "replicateFrom", target: target([{ uid: RES }]), params: { sourceId: OFF } },
        ],
      },
    ],
    "Копия g2",
  );
  const fail = main(page).getByRole("button", { name: "Создать правило о сбое" });
  await expect(fail).toBeEnabled();
  await expect(main(page).getByText(/^Если сервер не смог забрать записи, он даёт событие/)).toBeVisible();

  await test.step("неприменённое правило: кнопка недоступна, текст говорит почему", async () => {
    await main(page).locator('input[value="Копия g2"]').fill("Копия g2 — правка");
    // Старая берёт имя по уходу из поля
    await page.keyboard.press("Tab");
    await expect(fail).toBeDisabled();
    await expect(main(page).getByText(/Сначала применить это правило\.$/)).toBeVisible();
    await page.getByRole("button", { name: "Сбросить", exact: true }).click();
    await expect(fail).toBeEnabled();
  });

  await test.step("кнопка: новое правило с событием сбоя, приёмником и источником шага", async () => {
    await fail.click();
    await expect(
      main(page).getByRole("heading", { name: "Сбой копирования записей из «Хранилище — Офис»" }),
    ).toBeVisible();
    await expect(
      main(page)
        .getByText(
          "Если копирование записей: сервер не смог забрать записи · Сетевое хранилище — Резерв · хранилище-источник «Хранилище — Офис»",
          { exact: false },
        )
        .first(),
    ).toBeVisible();
  });

  await test.step("«Кому» у push: роли и пользователи, план называет роль", async () => {
    await main(page)
      .getByRole("combobox", { name: "Добавить действие", exact: true })
      .selectOption({ label: "Push-уведомление" });
    const to = main(page).getByRole("combobox", { name: "Кому", exact: true });
    await expect(to.locator("optgroup")).toHaveCount(2);
    await expect(to.locator("optgroup").first()).toHaveAttribute("label", "Роли");
    await expect(to.locator("optgroup").last()).toHaveAttribute("label", "Пользователи");
    await expect(to.locator("option").filter({ hasText: /^admin — Сергей Волков$/ })).toHaveCount(1);
    await to.selectOption({ label: "Оператор" });
    await expect(to).toHaveValue("role:80000003-0000-4000-8000-000000000000");
    await expect(main(page).getByText("кому: роль «Оператор»").first()).toBeVisible();
  });
});

/** Пункт списка по тексту: подписи и порядок групп у консолей разные */
async function choose(select: Locator, text: RegExp) {
  // По значению и без перебора подписей: перебор пунктов длинного списка роняет страницу Firefox под Playwright
  const option = select.locator("option").filter({ hasText: text }).first();
  const value = await option.getAttribute("value", { timeout: 2000 }).catch(() => null);
  if (value === null) throw new Error(`В списке нет ${String(text)}`);
  await select.selectOption({ value });
}

test("событие копирования записей: кнопка выбора называет хранилище, куда сервер копирует", async ({
  page,
  openApp,
}) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await choose(main(page).getByLabel("Добавить событие"), /^Копирование записей: сервер не смог забрать записи$/);
  await expect(
    main(page).getByRole("button", { name: "Выбрать хранилище, куда сервер копирует записи…", exact: true }),
  ).toBeVisible();
});
