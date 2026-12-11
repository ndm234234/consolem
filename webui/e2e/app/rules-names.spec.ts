import { expect, test } from "../stand.ts";
import { main, target, withRules } from "./rules-stand.ts";

// Из прототипа 151 (d93e0610): имя правила с несколькими событиями, короткое «Сервер: не проверено»
const DOMAIN = "10000001-0000-4000-8000-000000000000";
interface Rule {
  name: string;
  triggers: { event: string }[];
}

test("имя правила с несколькими событиями — по группе и числу", async ({ page, openApp, stand }) => {
  await openApp();
  await page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация").click();
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByRole("button", { name: "Несколько событий…" }).click();
  await expect(page.getByText("Выбрать события", { exact: true })).toBeVisible();
  const group = (name: string) => page.getByRole("treeitem", { name: `Выбрать все события группы: ${name}` });
  await group("Работоспособность системы").locator(".rl-tw").click();
  await group("Архивы").click();
  await group("Серверы: нагрузка").click();
  await page.getByRole("button", { name: "Добавить 3 события" }).click();
  await expect(main(page).getByLabel("Вид события 3")).toBeVisible();
  await page.getByRole("radio", { name: "Выключено" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await page
    .getByRole("button", { name: /^Применить/ })
    .last()
    .click();
  await expect(page.getByText("Правило создано:")).toBeVisible();
  const { items } = (await (await fetch(`${stand.url}/rules`)).json()) as { items: Rule[] };
  const made = items.find((r) => r.triggers.some((x) => x.event === "load.high"));
  expect(made?.name).toMatch(/^Работоспособность системы \(3\) →/);
});

test("«Сервер: не проверено» о многих устройствах — коротко и «Показать все»", async ({ page, openApp, stand }) => {
  await openApp();
  const name = "Пропуски по всему домену";
  await withRules(
    page,
    stand.url,
    [
      {
        name,
        serverId: "20000001-0000-4000-8000-000000000000",
        triggers: [
          {
            source: "unit",
            kinds: ["camera"],
            event: "device.restored",
            target: target([{ uid: DOMAIN, area: "domain" }]),
            match: {},
          },
        ],
        steps: [
          {
            type: "unitAction",
            action: "replicate",
            target: { ...target([]), fromEvent: true },
            params: { period: "offline" },
          },
        ],
      },
    ],
    name,
  );
  const line = main(page).getByText(/^Сервер: не проверено/);
  await expect(line).toContainText(
    "Сервер: не проверено — 11 устройств без связи: «Парковка», «Камера NVR 10», «Упаковка» и ещё 8. Правило работает. Сервер проверит устройства, когда связь с ними появится.",
  );
  const all = line.getByRole("button", { name: "Показать все" });
  await expect(all).toHaveAttribute("aria-expanded", "false");
  await all.click();
  await expect(line.getByRole("button", { name: "Свернуть" })).toHaveAttribute("aria-expanded", "true");
  await expect(
    main(page).getByText("«Пешеходный переход»: нет связи, что умеет устройство, не проверено"),
  ).toBeVisible();
});
