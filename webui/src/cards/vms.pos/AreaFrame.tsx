import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useT } from "../../core/i18n/I18n";
import { unitQuery } from "../../core/units/queries";
import { LiveVideo } from "../../form/frame/LiveVideo";
import { CORNERS, dragArea, overflows, type Area, type Grip } from "./area";
import { asStrings, fullColor, highlight, visibleLines, type Word } from "./receiptText";
import type { Pos } from "./usePos";

interface Props {
  pos: Pos;
  cameraId: string;
  area: Area;
  lines: readonly string[];
  onChange: (area: Area) => void;
}
interface Drag {
  grip: Grip;
  x: number;
  y: number;
  now: Area;
}
const percent = (v: number) => `${v * 100}%`;
const isGrip = (v: string | null): v is Grip => CORNERS.some((c) => c === v);

/** Живое видео камеры и зона титров на нём. В черновик зона уходит, когда кнопку отпустили. */
export function AreaFrame({ pos, cameraId, area, lines, onChange }: Props) {
  const t = useT();
  const layer = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const { x, y, w, h } = drag?.now ?? area;
  const camera = useQuery(unitQuery(cameraId)).data;
  const visible = visibleLines(lines, pos.rules);
  const tooSmall = overflows(visible, pos.lineHeight, { x, y, w, h });

  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !pos.open("overlays")) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const corner = e.target instanceof Element ? e.target.getAttribute("data-grip") : null;
    setDrag({ grip: isGrip(corner) ? corner : "move", x: e.clientX, y: e.clientY, now: area });
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const box = layer.current?.getBoundingClientRect();
    if (!drag || !box) return;
    const dx = (e.clientX - drag.x) / box.width;
    const dy = (e.clientY - drag.y) / box.height;
    setDrag({ ...drag, now: dragArea(area, drag.grip, dx, dy) });
  };
  const up = () => {
    if (drag) onChange(drag.now);
    setDrag(null);
  };
  return (
    <div className="vid live-frame pos-vid">
      <LiveVideo key={cameraId} camera={camera ?? { uid: cameraId }} said />
      {/* Кадр справа налево не переворачивается */}
      <div className="pos-layer" dir="ltr" ref={layer}>
        <div
          className={["pos-area", drag && "drag", tooSmall && "over"].filter(Boolean).join(" ")}
          role="group"
          aria-label={t("pos.area")}
          style={{
            insetInlineStart: percent(x),
            top: percent(y),
            width: percent(w),
            height: percent(h),
            touchAction: "none",
          }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
        >
          <div className="pos-txt" style={textStyle(pos)}>
            {visible.map((line, i) => (
              <div key={i}>
                {line === ""
                  ? " "
                  : highlight(line, pos.words).map(({ text, word }, k) =>
                      word ? (
                        <mark key={k} style={markStyle(word)}>
                          {text}
                        </mark>
                      ) : (
                        text
                      ),
                    )}
              </div>
            ))}
          </div>
          {CORNERS.map((c) => (
            <i key={c} className={`pos-h pos-h-${c}`} data-grip={c} />
          ))}
        </div>
        {tooSmall && (
          <div className="pos-fit" role="status">
            {t("pos.tooSmall")}
          </div>
        )}
      </div>
    </div>
  );
}

const markStyle = (w: Word): CSSProperties => ({
  color: fullColor(w.color),
  background: w.bgEnabled === false ? "transparent" : fullColor(w.bg),
});

function textStyle({ value, font, lineHeight }: Pos): CSSProperties {
  const style = asStrings(value("overlayFontStyle"));
  const lines = [style.includes("underline") && "underline", style.includes("strikeout") && "line-through"];
  const solid = 100 - Number(value("overlayBgTransparency") ?? 0);
  return {
    fontFamily: `${JSON.stringify(font)}, monospace`,
    fontSize: `${lineHeight * 45}cqw`,
    fontWeight: style.includes("bold") ? 700 : 400,
    fontStyle: style.includes("italic") ? "italic" : "normal",
    textDecoration: lines.filter(Boolean).join(" ") || "none",
    color: fullColor(value("overlayColor")),
    background: `color-mix(in srgb, ${fullColor(value("overlayBg"))} ${solid}%, transparent)`,
  };
}
