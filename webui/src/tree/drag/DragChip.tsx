import { useLayoutEffect, useRef } from "react";
import { useDrag } from "./dragStore";
import "./drag.css";

const AWAY = 14;
const EDGE = 8;

/** Подпись у курсора: что и куда переносят или почему нельзя. */
export function DragChip() {
  const chip = useDrag((s) => s.chip);
  const box = useRef<HTMLDivElement>(null);
  // Не за край окна
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !chip) return;
    const fit = (at: number, size: number, room: number) =>
      Math.max(EDGE, at + AWAY + size > room - EDGE ? at - AWAY - size : at + AWAY);
    const { offsetWidth: width, offsetHeight: height } = el;
    // Справа налево подпись стоит у правого края, а координаты мыши всегда от левого
    const start = getComputedStyle(el).direction === "rtl" ? window.innerWidth - width : 0;
    const x = fit(chip.x, width, window.innerWidth) - start;
    el.style.transform = `translate(${x}px, ${fit(chip.y, height, window.innerHeight)}px)`;
  }, [chip]);
  if (!chip) return null;
  return (
    <div ref={box} className={chip.no ? "drag-chip no" : "drag-chip"} role="status">
      {chip.text}
    </div>
  );
}
