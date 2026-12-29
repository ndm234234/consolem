import { expect, test, type Unit } from "./goal.ts";
import { applyOptions, openPage } from "../options-plan.ts";

// Цель пользователя: «чтобы у операторов тревога, которую ещё не взяли в работу, была заметнее» — и чтобы больше ничего в
// обработке тревог не изменилось. Путь — «Опции» → «Обработка тревог» → схема уровня. Итог на сервере: у каждого домена,
// который консоль может менять, уровень max, остальные поля тревог прежние, домены без связи прежние.

type Alarm = Record<string, unknown>;
const alarmOf = (d: Unit) => (d.properties["alarm"] ?? {}) as Alarm;

test("тревога заметнее у операторов всех доменов", async ({ page, api, go }) => {
  await api.need("listUnits", "patchUnit");
  const domainKind = (await api.kinds()).find((k) => k.kind === "domain");
  const schema = domainKind?.schema?.properties?.["alarm"] as { properties?: Record<string, unknown> } | undefined;
  api.absent(!schema?.properties?.["engagement"], "сервер не объявил вовлечённость оператора в тревогу");
  const domains = () => api.units("kind=domain&limit=200");
  const before = await domains();
  const online = before.filter((d) => d.status?.link !== "offline");
  api.absent(!online.length, "нет домена на связи");
  for (const d of online) await api.keep(d.uid, ["alarm"]);

  const open = async () => {
    await page.getByRole("tab", { name: "Опции", exact: true }).click();
    await openPage(page, "Обработка тревог");
  };
  await go();
  await open();
  // Уровни у доменов уже разные — сначала один на всех
  const same = page.getByRole("button", { name: /^Всем доменам как в/ });
  const max = page.getByRole("main").getByRole("radio", { name: /^Максимальная/ });
  await expect(max.first()).toBeVisible();
  if (await same.isVisible()) await same.click();
  await expect(max).toHaveCount(1);
  await page.getByRole("main").locator("label").filter({ hasText: "Максимальная" }).click();
  await expect(max).toBeChecked();
  await applyOptions(page);

  for (const d of await domains()) {
    const was = before.find((b) => b.uid === d.uid);
    if (!was) continue;
    const { engagement: now, ...rest } = alarmOf(d);
    const { engagement: old, ...others } = alarmOf(was);
    expect(now, d.name).toBe(online.some((o) => o.uid === d.uid) ? "max" : old);
    expect(rest, `${d.name}: остальное в обработке тревог прежнее`).toEqual(others);
  }
  await page.reload();
  await open();
  await expect(max).toBeChecked();
});
