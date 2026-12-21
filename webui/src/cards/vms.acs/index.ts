import type { ProfileCard } from "../../core/kinds/card";
import { lazyPart } from "../../ui/lazyPart";
import { planLines } from "./planLines";

const isElement = (properties: Record<string, unknown>) => properties["model"] !== undefined;

/** Порядок важен: контроллер, потом его части, среди них — реле. Зоны и группы зон — тот же объект СКУД: карточка ElementCard. */
export const acsCards: ProfileCard[] = [
  {
    for: "kind:acfa",
    tabs: () => [
      { id: "gen", label: "acs.tab.gen" },
      { id: "kids", label: "acs.tab.kids" },
    ],
    Card: lazyPart(async () => (await import("./ControllerCard")).ControllerCard),
    // В плане — подпись поля карточки, как у единиц
    planNames: { path: "acs.address" },
  },
  ...["vms.acs/1", "kind:relay"].map((profile): ProfileCard => ({
    for: profile,
    tabs: ({ properties }) => (isElement(properties) ? [{ id: "gen", label: "card.main" }] : []),
    Card: lazyPart(async () => (await import("./ElementCard")).ElementCard),
    // В плане — подпись поля карточки, как в старой
    planNames: { path: "acs.address" },
    // Настройки шаблона: подпись из шаблона, объекты — по названию
    planLines,
  })),
];
