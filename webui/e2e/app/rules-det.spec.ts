import { expect, test } from "../stand.ts";
import { target, withRules } from "./rules-stand.ts";

// Список «Автоматизации» (прототип 153, пункт D9): фильтр «Правила детекторов» и метка «детектор «…»» у правила детектора —
// правила с одним событием, в нём match.detector
const DET = "30000016-0000-4000-8000-000000000000"; // «Детектор движения» на камере «Главный вход»
const CAM = "30000013-0000-4000-8000-000000000000";
const NAME = "Метка: правило детектора";

test("фильтр «Правила детекторов» и метка «детектор «…»» в строке правила", async ({ page, openApp, stand }) => {
  await openApp();
  const trigger = {
    source: "unit",
    kinds: ["camera"],
    event: "motion",
    target: target([{ uid: CAM }]),
    match: { detector: DET },
  };
  await withRules(page, stand.url, [{ name: NAME, enabled: false, triggers: [trigger] }], NAME);
  // Метка стоит в строке рядом с именем; у других правил её нет
  const tag = page.getByText("детектор «Детектор движения»", { exact: true });
  await expect(tag).toHaveCount(1);
  await expect(tag.locator("..")).toContainText(NAME);
  const other = page.getByText("Охрана входа ночью", { exact: true });
  await expect(other.first()).toBeVisible();
  await expect(other.first().locator("..")).not.toContainText("детектор «");

  const chips = page.getByRole("toolbar", { name: "Фильтр правил" });
  const chip = chips.getByRole("button", { name: /^Правила детекторов/ });
  const rules = (await (await fetch(`${stand.url}/rules`)).json()) as {
    items: { start: string; triggers: { match: Record<string, unknown> }[] }[];
  };
  const det = rules.items.filter(
    (r) => r.start === "event" && r.triggers.length === 1 && !!r.triggers[0]?.match["detector"],
  );
  await expect(chip).toHaveText(`Правила детекторов${det.length}`);
  // «Охрана входа ночью» — в списке и в «реагируют ещё 2 правила» открытого правила; фильтр убирает её из списка
  const before = await other.count();
  await chip.click();
  await expect(tag).toBeVisible();
  await expect(other).toHaveCount(before - 1);
});
