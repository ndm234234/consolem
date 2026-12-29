import { expect, may, test, type Unit } from "./goal.ts";
import { keepOptions, offline } from "./options-state.ts";
import { applyOptions, openPage } from "../options-plan.ts";

// Цель пользователя: «чтобы у операторов тревога, которую ещё не взяли в работу, была заметнее» — и чтобы больше ничего в
// обработке тревог не изменилось. Путь — «Опции» → «Обработка тревог» → схема уровня. Итог на сервере: у каждого домена,
// который консоль может менять, уровень max, остальные поля тревог прежние, остальные домены прежние.

const alarmOf = (d: Unit) => (d.properties["alarm"] ?? {}) as Record<string, unknown>;

test("тревога заметнее у операторов всех доменов", async ({ page, api, go }) => {
  await api.need("listUnits", "patchUnit");
  const domains = () => api.units("implements=core.domain/1");
  const kinds = new Set((await domains()).map((d) => d.kind));
  const declared = (await api.kinds()).filter((k) => kinds.has(k.kind)).map((k) => k.schema?.properties?.["alarm"]);
  api.absent(
    !declared.some(
      (alarm) => (alarm as { properties?: Record<string, unknown> } | undefined)?.properties?.["engagement"],
    ),
    "сервер не объявил вовлечённость оператора в тревогу",
  );
  const open = (await domains()).filter((d) => !offline(d) && may(d, "alarm"));
  api.absent(!open.length, "нет домена, который можно менять");
  await keepOptions(api, { domain: ["alarm.engagement"] });
  // Уровень уже самый высокий — менять нечего: сначала прежний
  if (open.every((d) => alarmOf(d)["engagement"] === "max"))
    for (const d of open) await api.patch(d.uid, { properties: { alarm: { engagement: "medium" } } });
  const before = await domains();

  const toAlarms = async () => {
    await page.getByRole("tab", { name: "Опции", exact: true }).click();
    await openPage(page, "Обработка тревог");
  };
  await go();
  await toAlarms();
  // Значение у доменов одно — схема одна на всех, разные — кнопка у каждого домена; закрытые домены не трогаем
  const max = page.getByRole("main").getByRole("radio", { name: /^Максимальная/ });
  await expect(max.first()).toBeVisible();
  for (const choice of await max.all()) if (await choice.isEnabled()) await choice.click();
  await applyOptions(page);

  for (const d of await domains()) {
    const was = before.find((b) => b.uid === d.uid);
    if (!was) continue;
    const { engagement: now, ...rest } = alarmOf(d);
    const { engagement: old, ...others } = alarmOf(was);
    expect(now, d.name).toBe(open.some((o) => o.uid === d.uid) ? "max" : old);
    expect(rest, `${d.name}: остальное в обработке тревог прежнее`).toEqual(others);
  }
  await page.reload();
  await toAlarms();
  await expect(
    page
      .getByRole("main")
      .getByRole("radio", { name: /^Максимальная/, checked: true })
      .first(),
  ).toBeVisible();
});
