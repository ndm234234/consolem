import type { Unit } from "../core/api/gen/contract.schemas";
import type { ProfileCard } from "../core/kinds/card";
import { isPlugin, PLUGIN } from "../core/kinds/plugin";
import type { System } from "../core/kinds/system";

function fitsTo(system: System, unit: Unit) {
  const profiles = system.kinds.get(unit.kind)?.implements ?? [];
  const plugin = isPlugin(system, unit.kind);
  return (c: ProfileCard) => c.for === `kind:${unit.kind}` || profiles.includes(c.for) || (plugin && c.for === PLUGIN);
}
/** Карточка объекта; null — форма по схеме. */
export function cardFor(system: System, unit: Unit, cards: readonly ProfileCard[]): ProfileCard | null {
  const fits = fitsTo(system, unit);
  return cards.find((c) => fits(c) && c.tabs(unit, system, []).length) ?? null;
}
/** Чьи слова в плане: карточки, а без вкладок — только слова. */
export function planCardFor(system: System, unit: Unit, cards: readonly ProfileCard[]): ProfileCard | null {
  return cardFor(system, unit, cards) ?? cards.find((c) => fitsTo(system, unit)(c)) ?? null;
}
