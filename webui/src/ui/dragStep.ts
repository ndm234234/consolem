const FAR = 6;
const EDGE = 48;
const SPEED = 12;

interface Drag {
  onStart: () => void;
  /** Мышь встала над этой точкой экрана; и тогда, когда страница прокрутилась под ней */
  onMove: (x: number, y: number) => void;
  /** Отпустили — true; отменили клавишей Esc — false */
  onEnd: (dropped: boolean) => void;
}
/**
 * Перенос мышью: начинается, когда мышь ушла от места нажатия, поэтому обычный щелчок остаётся щелчком. У края страницы
 * раздела она прокручивается. Не draggable: Firefox не переносит кнопку. Возвращает отмену: схемы на экране больше нет.
 */
export function dragStep(from: { x: number; y: number; el: HTMLElement }, { onStart, onMove, onEnd }: Drag) {
  const off = new AbortController();
  const { signal } = off;
  const page = from.el.closest<HTMLElement>(".sc");
  let on = false;
  let at = { x: from.x, y: from.y };
  let frame = 0;
  const scroll = () => {
    if (page) {
      const { top, bottom } = page.getBoundingClientRect();
      const by = at.y < top + EDGE ? -SPEED : at.y > bottom - EDGE ? SPEED : 0;
      const was = page.scrollTop;
      if (by) page.scrollTop += by;
      if (page.scrollTop !== was) onMove(at.x, at.y);
    }
    frame = requestAnimationFrame(scroll);
  };
  const end = (dropped: boolean, held = false) => {
    off.abort();
    cancelAnimationFrame(frame);
    if (!on) return;
    // Отпустили над кнопкой, с которой начали, — щелчка не было. После Esc кнопку мыши ещё держат: щелчок придёт позже
    const stop = new AbortController();
    window.addEventListener("click", (e) => e.stopPropagation(), { capture: true, signal: stop.signal });
    const release = () => setTimeout(() => stop.abort());
    if (held) window.addEventListener("pointerup", release, { capture: true, signal: stop.signal });
    else release();
    onEnd(dropped);
  };
  window.addEventListener(
    "pointermove",
    (e) => {
      at = { x: e.clientX, y: e.clientY };
      if (!on && Math.hypot(at.x - from.x, at.y - from.y) < FAR) return;
      if (!on) {
        on = true;
        onStart();
        frame = requestAnimationFrame(scroll);
      }
      onMove(at.x, at.y);
    },
    { signal },
  );
  window.addEventListener("pointerup", () => end(true), { signal });
  window.addEventListener("pointercancel", () => end(false), { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !on) return;
      e.preventDefault();
      e.stopPropagation();
      end(false, true);
    },
    { signal, capture: true },
  );
  return () => {
    off.abort();
    cancelAnimationFrame(frame);
  };
}
