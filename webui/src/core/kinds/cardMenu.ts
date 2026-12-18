import { createStore } from "zustand/vanilla";
import type { CardMenuItem, ProfileCard } from "./card";
import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import type { MessageKey } from "../i18n/languages";
import type { System } from "./system";

const cards = createStore<{ list: readonly ProfileCard[] }>(() => ({ list: [] }));
/** Список карточек знает оболочка, а меню рисует и дерево. */
export function setMenuCards(list: readonly ProfileCard[]) {
  cards.setState({ list });
}

/** Пункты меню, которые добавляет карточка профиля. */
export function cardMenu(system: System, kind: string): readonly CardMenuItem[] {
  const found = system.kinds.get(kind);
  if (!found) return [];
  return cardOf(kind, found)?.menu?.(found, system) ?? [];
}

const cardOf = (kind: string, found: UnitKind) =>
  cards.getState().list.find((c) => c.for === `kind:${kind}` || found.implements?.includes(c.for));

type Words = Parameters<NonNullable<ProfileCard["planText"]>>;
/** Схема свойства с подписями карточки, если схема их не даёт: их видит и правка нескольких. */
export function withCardWords<S extends object>(
  system: System,
  kind: string,
  name: string,
  schema: S,
  t: Words[2],
  text: Words[3],
): S {
  const found = system.kinds.get(kind);
  const words = found ? cardOf(kind, found)?.planText?.(["properties", name], found, t, text) : undefined;
  return {
    ...(words?.label && { "x-label": words.label }),
    ...(words?.values && { "x-enum-labels": words.values }),
    ...schema,
  };
}

/** Почему поле у объекта не действует, если правка values его применит; null — действует. Слова — карточки вида. */
export function cardFieldOff(
  system: System,
  unit: Unit,
  name: string,
  values: Readonly<Record<string, unknown>> = {},
): MessageKey | null {
  const found = system.kinds.get(unit.kind);
  const after = { ...unit, properties: { ...unit.properties, ...values } };
  return found ? (cardOf(unit.kind, found)?.fieldOff?.(after, name) ?? null) : null;
}
