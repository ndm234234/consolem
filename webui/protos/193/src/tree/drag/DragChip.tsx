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
    el.style.transform = `translate(${fit(chip.x, el.offsetWidth, window.innerWidth)}px, ${fit(chip.y, el.offsetHeight, window.innerHeight)}px)`;
  }, [chip]);
  if (!chip) return null;
  return (
    <div ref={box} className={chip.no ? "drag-chip no" : "drag-chip"} role="status">
      {chip.text}
    </div>
  );
}
