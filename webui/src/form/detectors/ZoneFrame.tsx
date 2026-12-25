import { useEffect, useEffectEvent, useId, useRef } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { same } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { isKeyElsewhere } from "../../ui/elsewhere";
import { Icon } from "../../ui/Icon";
import { closeArea, context, down, key, move, up, type Areas } from "../frame/areas";
import type { Point } from "../frame/geometry";
import { FrameStage } from "../frame/FrameStage";
import { LiveVideo } from "../frame/LiveVideo";
import { Figure, SizeBox, Started, Toward } from "./figures";
import type { Settings } from "./family";
import { MarkFigures } from "./MarkFigures";
import { canMark } from "./marks";
import type { Size } from "./size";
import type { Marks } from "./useMarks";
import { useSizeBoxes } from "./useSizeBoxes";
import { limitsOf, type Frame, type Shape } from "./useFrame";

interface Props {
  camera: Unit | null;
  frame: Frame;
  /** Чужие зоны: бледно, мышь их не берёт */
  pale?: readonly Shape[];
  /** Рамки размера объекта */
  size?: Size | null;
  /** Нет — рамки только видно */
  onSize?: ((size: Size) => void) | undefined;
  /** Стоп-кадр */
  frozen?: boolean;
  /** Чьи бледные зоны показать ярче */
  hovered?: string | null;
  /** Открытый поддетектор: его области сплошные, как у старой */
  opened?: string | null;
  hidden?: boolean;
  /** Рейки, рамка человека, сектора, шкала */
  marks?: { drawn: Marks; settings: Settings };
  /** Зоны и линии не правят; рамки размера и отметки закрывают onSize и поля отметок */
  locked: boolean;
  /** Щёлкнули область, не сдвинув */
  onTap?: ((key: string) => void) | undefined;
  /** Кадр мастера: в рамке, под видео — слова источника, как liveFrameHtml старой; не окно детектора */
  framed?: boolean;
}
/** Кадр камеры с зонами и линиями детектора. */
export function ZoneFrame(props: Props) {
  const {
    camera,
    frame,
    pale = [],
    size = null,
    onSize,
    frozen = false,
    hovered,
    opened = null,
    hidden = false,
    marks,
    locked,
    onTap,
    framed = false,
  } = props;
  const t = useT();
  const hatch = useId();
  const stage = useRef<HTMLDivElement>(null);
  const { shapes, areas, draw } = frame;
  const apply = (next: Areas) => {
    if (!locked) frame.apply(next);
  };
  const drawing = draw?.key;
  useEffect(() => {
    // Рисовать начинают кнопкой в панели, а Esc и Enter нужны кадру
    if (drawing) stage.current?.focus({ preventScroll: true });
  }, [drawing]);
  const added = marks?.drawn.count;
  useEffect(() => {
    if (added) stage.current?.scrollIntoView({ block: "nearest" });
  }, [added]);
  const limits = limitsOf(shapes);
  const boxes = useSizeBoxes(size, (next) => onSize?.(next));
  const finish = () => {
    const { drag, area } = areas;
    const tapped = drag?.what === "area" && area !== null && same(areas.areas[area], drag.was);
    apply(up(areas, limits));
    const shape = tapped ? shapes[area] : undefined;
    if (shape) onTap?.(shape.key);
  };
  const empty = hidden && !draw;
  const grab = (at: Point, hit: string | null) => {
    if (!draw && marks?.drawn.down(at, hit)) frame.select(null);
    else if (!onSize || !boxes.down(at, hit)) apply(down(areas, at, hit, limits));
  };
  const active = (!locked || !!onSize || (!!marks && canMark(marks.settings))) && (!empty || size !== null);
  const press = (name: string, shiftKey: boolean) => {
    const next = locked ? null : key(areas, name, shiftKey, limits);
    if (next) apply(next);
    return next !== null;
  };
  // Начатую фигуру и выбранную точку клавиши знают и тогда, когда фокус не на кадре
  const onPageKey = useEffectEvent((e: KeyboardEvent) => {
    if (!active || e.target === stage.current || isKeyElsewhere(e)) return;
    const drawingKeys = areas.started.length ? ["Escape", "Enter", "Backspace"] : ["Escape"];
    const ours = draw ? drawingKeys : areas.point !== null ? ["Delete", "Backspace"] : [];
    if (!ours.includes(e.key) || !press(e.key, e.shiftKey)) return;
    e.preventDefault();
    e.stopPropagation();
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      onPageKey(e);
    };
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);
  const stageOf = (
    <FrameStage
      ref={stage}
      behind={camera && <LiveVideo key={camera.uid} camera={camera} frozen={frozen} said={framed} tag={!framed} />}
      // В мастере цвета зон даёт рисунок (.dwe), как у редактора старой: окна детектора (.dw) вокруг нет
      overlay={framed ? "zone-svg dw-ov dwe" : "dw-ov"}
      label={t("det.frame")}
      // Кадр мастера — с рамкой и отступами кадра старой (.vid)
      className={[framed && "vid live-frame", draw && "draw"].filter(Boolean).join(" ")}
      {...(active && {
        onDown: grab,
        onMove: (at) => !marks?.drawn.move(at) && !boxes.move(at) && apply(move(areas, at, limits)),
        onUp: () => !marks?.drawn.up() && !boxes.up() && areas.drag && finish(),
        onDouble: () => apply(closeArea(areas, limits)),
        onContext: (hit, at) => apply(context(areas, hit, limits, at)),
        onKey: press,
      })}
    >
      <defs>
        <pattern id={hatch} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.2" height="3" fill="rgba(255,120,120,.55)" />
        </pattern>
      </defs>
      {!empty && pale.map((s) => <Figure key={s.key} shape={s} pale lit={s.owner === hovered} hatch={hatch} />)}
      {!empty &&
        shapes.map((s, i) => (
          <Figure
            key={s.key}
            shape={s}
            hatch={hatch}
            index={i}
            selected={frame.selected === s.key}
            open={opened !== null && s.owner === opened}
            point={frame.selected === s.key ? areas.point : null}
            handles={!draw && !locked}
            noMid={framed}
          />
        ))}
      {!empty &&
        shapes.map((s) => {
          const to = s.toward === undefined ? undefined : shapes.find((x) => x.key === s.toward);
          return to && <Toward key={`${s.key}>`} from={s} to={to} />;
        })}
      {marks && !empty && <MarkFigures settings={marks.settings} marks={marks.drawn} handles={!draw} />}
      {size &&
        (["min", "max"] as const).map((part) => (
          <SizeBox key={part} part={part} at={boxes.at[part]} size={size[part]} label={t(`det.size.${part}On`)} />
        ))}
      {draw && <Started areas={areas} color={draw.color} />}
    </FrameStage>
  );
  if (!framed) return stageOf;
  return (
    <div className={["lf-wrap", frozen && "frz", hidden && "geo-off"].filter(Boolean).join(" ")}>
      {stageOf}
      {frozen && (
        <span className="lf-frz-tag">
          <Icon name="pause" size={12} />
          {t("det.frame.freeze")}
        </span>
      )}
    </div>
  );
}
