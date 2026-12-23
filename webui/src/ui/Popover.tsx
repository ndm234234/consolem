import { Popover as Base } from "@base-ui/react/popover";
import { PreviewCard } from "@base-ui/react/preview-card";
import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { WindowFrom } from "./WindowFrom";

interface Props {
  button: ReactElement;
  className: string;
  children: ReactNode;
}
// Панель не входит в окно — сдвигается к его краю
const INSIDE = {
  collisionPadding: 8,
  collisionAvoidance: { side: "flip", align: "shift", fallbackAxisSide: "none" },
} as const;

/** Кнопка, которая закрывает панель. */
export function PopoverClose({ button }: { button: ReactElement }) {
  return <Base.Close render={button} />;
}

/** Панель у кнопки. Esc и щелчок мимо закрывают её. still — панель стоит, где открылась, даже если кнопка сдвинулась. */
export function Popover({
  button,
  className,
  gap = 8,
  still = false,
  children,
}: Props & { gap?: number; still?: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<DOMRect>();
  return (
    <Base.Root
      onOpenChange={(open) => {
        if (open && still) setPlace(trigger.current?.getBoundingClientRect());
      }}
    >
      <Base.Trigger ref={trigger} render={button} />
      <Base.Portal>
        <Base.Positioner
          {...(place && { anchor: { getBoundingClientRect: () => place } })}
          sideOffset={gap}
          align="start"
          {...INSIDE}
          style={{ zIndex: 60 }}
        >
          <Base.Popup className={`${className} open`} style={{ position: "static" }}>
            <WindowFrom />
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

/** Панель у места под указателем: фокус не берёт, в неё можно перевести указатель. */
export function HoverAt({
  anchor,
  className,
  onEnter,
  onLeave,
  children,
}: Omit<Props, "button"> & { anchor: Element; onEnter: () => void; onLeave: () => void }) {
  return (
    <PreviewCard.Root open>
      <PreviewCard.Portal>
        <PreviewCard.Positioner anchor={anchor} sideOffset={4} align="start" {...INSIDE} style={{ zIndex: 59 }}>
          <PreviewCard.Popup
            className={className}
            style={{ position: "static" }}
            onMouseEnter={onEnter}
            onMouseLeave={onLeave}
          >
            {children}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}

/** Панель у места без своей кнопки: у ячейки таблицы. */
export function PopoverAt({
  anchor,
  className,
  onClose,
  children,
}: Omit<Props, "button"> & { anchor: Pick<Element, "getBoundingClientRect">; onClose: () => void }) {
  return (
    <Base.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Base.Portal>
        <Base.Positioner anchor={anchor} sideOffset={4} align="start" {...INSIDE} style={{ zIndex: 60 }}>
          <Base.Popup className={`${className} open`} style={{ position: "static" }}>
            <WindowFrom />
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
