import type { Unit } from "../core/api/gen/contract.schemas";
import type { ProfileCard } from "../core/kinds/card";
import type { System } from "../core/kinds/system";

function fitsTo(system: System, unit: Unit) {
  const profiles = system.kinds.get(unit.kind)?.implements ?? [];
  return (c: ProfileCard) => c.for === `kind:${unit.kind}` || profiles.includes(c.for);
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
