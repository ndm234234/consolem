import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useT } from "../../core/i18n/I18n";
import { DETAILS, detailsWidth } from "./detailsWidth";

const STEP = 20;

/** Список и подробности справа. Границу между ними тянут мышью или двигают стрелками; ширину помнит браузер. */
export function Split({ children, side }: { children: ReactNode; side: ReactNode }) {
  const t = useT();
  const pane = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(detailsWidth.read);
  const [active, setActive] = useState(false);
  // Уже DETAILS.min не делаем; шире не даёт сам список (journal.css), поэтому помним то, что видно
  const put = (px: number) => setWidth(Math.max(DETAILS.min, Math.round(px)));
  const seen = () => Math.round(pane.current?.getBoundingClientRect().width ?? width);
  const keep = (px: number) => {
    setWidth(px);
    detailsWidth.save(px);
  };
  const rtl = (el: Element) => getComputedStyle(el).direction === "rtl";
  const moved = useRef(false);
  const pull = (e: PointerEvent) => {
    const box = pane.current?.getBoundingClientRect();
    const half = e.currentTarget.getBoundingClientRect().width / 2;
    if (box) put((rtl(e.currentTarget) ? e.clientX - box.left : box.right - e.clientX) - half);
  };
  const done = () => {
    if (!active) return;
    setActive(false);
    keep(seen());
  };
  if (!side) return <div className="jr-body">{children}</div>;
  return (
    <div className="jr-body jr-open" style={{ "--jr-side": `${width}px` } as CSSProperties}>
      {children}
      <div
        className={active ? "dw-grip jr-grip on" : "dw-grip jr-grip"}
        role="separator"
        aria-orientation="vertical"
        aria-label={t("log.width")}
        title={active ? undefined : t("log.widthHint")}
        aria-valuenow={width}
        aria-valuemin={DETAILS.min}
        tabIndex={0}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          moved.current = false;
          setActive(true);
        }}
        onPointerMove={(e) => {
          if (!active) return;
          moved.current = true;
          pull(e);
        }}
        onPointerUp={(e) => {
          // Последний шаг мыши браузер мог ещё не нарисовать, а запоминаем мы то, что видно
          if (active && moved.current) flushSync(() => pull(e));
          done();
        }}
        onPointerCancel={done}
        onKeyDown={(e) => {
          const by = e.key === "ArrowLeft" ? STEP : e.key === "ArrowRight" ? -STEP : 0;
          if (!by) return;
          e.preventDefault();
          keep(Math.max(DETAILS.min, seen() + (rtl(e.currentTarget) ? -by : by)));
        }}
        onDoubleClick={() => keep(DETAILS.usual)}
      />
      <aside ref={pane} className="pj-side" aria-label={t("log.details")}>
        {side}
      </aside>
    </div>
  );
}
