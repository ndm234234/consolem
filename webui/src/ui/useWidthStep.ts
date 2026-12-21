import { useLayoutEffect, useState, type RefObject } from "react";

/** Сколько порогов ширины (px, по возрастанию) прошёл блок; 0 — он уже первого. Меряем блок, а не экран: рядом стоят дерево и панели. */
export function useWidthStep(block: RefObject<HTMLElement | null>, steps: readonly number[]): number {
  const [step, setStep] = useState(steps.length);
  useLayoutEffect(() => {
    const el = block.current;
    if (!el) return;
    const measure = () => setStep(steps.filter((px) => el.clientWidth >= px).length);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [block, steps]);
  return step;
}
