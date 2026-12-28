const FAR = 6;
const EDGE = 48;
const SPEED = 12;

/** Под точкой экрана — элемент what (селектор) или то, что внутри него. */
export const isOver = (what: string, x: number, y: number) => document.elementFromPoint(x, y)?.closest(what) != null;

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
 * area — своя область прокрутки (дерево): её крутят, только пока мышь над ней по ширине.
 */
export function dragStep(
  from: { x: number; y: number; el: HTMLElement },
  { onStart, onMove, onEnd }: Drag,
  area?: HTMLElement,
) {
  const off = new AbortController();
  const { signal } = off;
  const page = area ?? from.el.closest<HTMLElement>(".sc");
  let on = false;
  let at = { x: from.x, y: from.y };
  let frame = 0;
  const scroll = () => {
    if (page) {
      const { top, bottom, left, right } = page.getBoundingClientRect();
      const aside = area !== undefined && (at.x < left || at.x > right);
      const by = aside ? 0 : at.y < top + EDGE ? -SPEED : at.y > bottom - EDGE ? SPEED : 0;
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
    if (held) {
      window.addEventListener("pointerup", release, { capture: true, signal: stop.signal });
      // Отпустили вне страницы: новое нажатие — уже новый щелчок
      window.addEventListener("pointerdown", () => stop.abort(), { capture: true, signal: stop.signal });
    } else release();
    onEnd(dropped);
  };
  window.addEventListener(
    "pointermove",
    (e) => {
      // Кнопку отпустили там, где страница этого не увидела: перенос не прилипает к мыши
      if (!(e.buttons & 1)) {
        end(false);
        return;
      }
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
  window.addEventListener("blur", () => end(false, true), { signal });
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
