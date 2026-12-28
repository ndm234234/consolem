import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { moved } from "../model";
import { markMoved } from "../moves";

/** Куда встаёт фокус: к новому пункту и за пунктом, который двигают. take новый на каждый раз. */
interface Focus {
  index: number;
  part: "kind" | "up" | "down";
  take: (el: HTMLElement | null) => void;
}
/** Перестановка пунктов списка: фокус идёт за пунктом, чтец экрана слышит новое место. */
export function useMoves<T extends object>(steps: readonly T[], prefix: string, onChange: (steps: T[]) => void) {
  const t = useT();
  const [focus, setFocus] = useState<Focus | null>(null);
  // Куда встал пункт — для чтеца экрана, как в старой
  const [said, setSaid] = useState("");
  const focusOn = (index: number, part: Focus["part"]) =>
    setFocus({ index, part, take: (el) => el?.focus({ preventScroll: part !== "kind" }) });
  const taker = (index: number, part: Focus["part"]) =>
    focus?.index === index && focus.part === part ? focus.take : undefined;
  const move = (i: number, by: 1 | -1) => {
    const to = i + by;
    // Пункт встал с краю: на прежней кнопке фокусу места нет
    const edge = to === 0 || to === steps.length - 1;
    focusOn(to, by > 0 === edge ? "up" : "down");
    setSaid(t("rules.stepMoved", { n: `${prefix}${to + 1}` }));
    if (steps[i]) markMoved(steps[i]);
    onChange(moved(steps, i, by));
  };
  return { said, say: setSaid, move, focusOn, taker };
}
