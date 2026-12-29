import type { Page } from "@playwright/test";
import { type Api, expect, may, test, type Unit } from "./goal.ts";
import { keepOptions, offline } from "./options-state.ts";
import { applyOptions, openPage } from "../options-plan.ts";

// Цели пользователя: «чтобы у операторов тревога, которую ещё не взяли в работу, была заметнее» — у всех доменов; «чтобы у
// операторов одного домена тревоги не мигали, а у остальных всё осталось как было». Путь — «Опции» → «Обработка тревог» →
// схема уровня. Итог на сервере: новый уровень только у названных доменов, остальное в обработке тревог прежнее.

const alarmOf = (d: Unit) => (d.properties["alarm"] ?? {}) as Record<string, unknown>;
const domains = (api: Api) => api.units("implements=core.domain/1");
const setLevel = (api: Api, d: Unit, engagement: string) => api.patch(d.uid, { properties: { alarm: { engagement } } });

/** Домены, которые консоль может менять; их уровни вернёт уборка. */
async function editable(api: Api) {
  await api.need("listUnits", "patchUnit");
  const all = await domains(api);
  const declared = (await api.kinds())
    .filter((k) => all.some((d) => d.kind === k.kind))
    .map((k) => k.schema?.properties?.["alarm"] as { properties?: Record<string, unknown> } | undefined);
  api.absent(
    !declared.some((alarm) => alarm?.properties?.["engagement"]),
    "сервер не объявил вовлечённость оператора в тревогу",
  );
  const open = all.filter((d) => !offline(d) && may(d, "alarm"));
  api.absent(!open.length, "нет домена, который можно менять");
  await keepOptions(api, { domain: ["alarm.engagement"] });
  return open;
}
async function toAlarms(page: Page) {
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await openPage(page, "Обработка тревог");
}
/** Уровень level — у доменов of; остальные домены и остальные поля тревог — как в before. */
async function onlyThese(api: Api, before: readonly Unit[], of: readonly Unit[], level: string) {
  for (const d of await domains(api)) {
    const was = before.find((b) => b.uid === d.uid);
    if (!was) continue;
    const { engagement: now, ...rest } = alarmOf(d);
    const { engagement: old, ...others } = alarmOf(was);
    expect(now, d.name).toBe(of.some((o) => o.uid === d.uid) ? level : old);
    expect(rest, `${d.name}: остальное в обработке тревог прежнее`).toEqual(others);
  }
}

test("тревога заметнее у операторов всех доменов", async ({ page, api, go }) => {
  const open = await editable(api);
  // Уровень уже самый высокий — менять нечего: сначала прежний
  if (open.every((d) => alarmOf(d)["engagement"] === "max")) for (const d of open) await setLevel(api, d, "medium");
  const before = await domains(api);

  await go();
  await toAlarms(page);
  // Значение у доменов одно — схема одна на всех, разные — кнопка у каждого домена; закрытые домены не трогаем
  const max = page.getByRole("main").getByRole("radio", { name: /^Максимальная/ });
  await expect(max.first()).toBeVisible();
  for (const choice of await max.all()) if (await choice.isEnabled()) await choice.click();
  await applyOptions(page);
  await onlyThese(api, before, open, "max");

  await page.reload();
  await toAlarms(page);
  const chosen = page.getByRole("main").getByRole("radio", { name: /^Максимальная/, checked: true });
  await expect(chosen.first()).toBeVisible();
});

test("у операторов одного домена тревоги не мигают, у остальных — как было", async ({ page, api, go }) => {
  const [one] = (await editable(api)).slice(-1);
  api.absent((await domains(api)).length < 2, "домен один: остальных нет");
  if (!one) return;
  if (alarmOf(one)["engagement"] === "none") await setLevel(api, one, "medium");
  const before = await domains(api);

  await go();
  await toAlarms(page);
  await page.getByRole("button", { name: "Выбрать домен" }).click();
  await page.getByRole("menuitemradio", { name: one.name }).first().click();
  await expect(page.locator("#domainBtn")).toContainText(one.name);
  await page
    .getByRole("main")
    .getByRole("radio", { name: /^Отсутствует/ })
    .click();
  await applyOptions(page);
  await onlyThese(api, before, [one], "none");
});
