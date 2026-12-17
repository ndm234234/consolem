import { useLayoutEffect, useRef, type ReactNode } from "react";
import "./grow.css";

/** Место, высота которого меняется плавно: то, что ниже, съезжает, а не прыгает. */
export function Grow({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = outer.current;
    const body = inner.current;
    if (!box || !body) return;
    let width = -1;
    const watch = new ResizeObserver(() => {
      // Ширину меняет окно или панель, а не правка: высота идёт за ней сразу
      const moves = body.offsetWidth === width && box.offsetHeight !== body.offsetHeight;
      width = body.offsetWidth;
      box.classList.toggle("is-moving", moves);
      box.style.height = `${body.offsetHeight}px`;
    });
    const stop = (e: TransitionEvent) => {
      if (e.target !== box) return;
      box.classList.remove("is-moving");
      keepFocused(box);
    };
    watch.observe(body);
    box.addEventListener("transitionend", stop);
    return () => {
      watch.disconnect();
      box.removeEventListener("transitionend", stop);
    };
  }, []);
  return (
    <div className="grow" ref={outer}>
      <div className="grow-in" ref={inner}>
        {children}
      </div>
    </div>
  );
}

const GAP = 12;
/** Поле, в котором работают, уехало за край страницы — плавно вернуть его. */
function keepFocused(box: HTMLElement) {
  const el = document.activeElement;
  const page = box.closest(".sc");
  if (!el || !page || !box.contains(el)) return;
  const at = el.getBoundingClientRect();
  const view = page.getBoundingClientRect();
  const down = at.bottom + GAP - view.bottom;
  const up = at.top - GAP - view.top;
  const top = down > 0 ? down : Math.min(up, 0);
  if (top) page.scrollBy({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
