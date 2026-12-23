import { Menu as Base } from "@base-ui/react/menu";
import { useRef, type ReactElement, type ReactNode, type RefObject } from "react";
import { WindowFrom } from "./WindowFrom";

interface MenuItem {
  id: string;
  label: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  /** Пункт, который делает и двойной щелчок */
  main?: boolean;
  /** Подсказка */
  hint?: string;
  className?: string;
  /** Отмечен: пункт — выбор из нескольких */
  checked?: boolean;
  /** Подсказка */
  title?: string | undefined;
  onPick: () => void;
}
/** Подзаголовок или черта между пунктами */
interface MenuGap {
  id: string;
  gap: true;
  label?: ReactNode;
}
export type MenuEntry = MenuItem | MenuGap;

// Два вида меню: у строки дерева и широкое, с пояснениями под пунктами
const LOOKS = {
  tree: { popup: "tctx open", head: "tctx-head", gap: "tctx-sep", item: "", danger: "tctx-danger" },
  wide: { popup: "acc-menu", head: "acc-mi-h", gap: "acc-sep", item: "mi", danger: "danger" },
};
interface Props {
  side?: "bottom" | "inline-end" | "top";
  /** Каким краем меню стоит по кнопке */
  align?: "start" | "end";
  /** Выбор одного значения: вид списка со счётчиками */
  choice?: string;
  look?: keyof typeof LOOKS;
  /** Кнопка, которая открывает меню */
  button: ReactElement;
  /** Функция — пункты собирают, когда меню открывают */
  items: MenuEntry[] | (() => MenuEntry[]);
}
interface Opened {
  /** Открыто ли меню, если его открывают и не своей кнопкой */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
/** Меню кнопки. Стрелки, Home/End, первая буква и Esc — сами. */
export function Menu({ button, open, onOpenChange, ...rest }: Props & Opened) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Base.Root
      {...(open !== undefined && { open })}
      {...(onOpenChange && {
        onOpenChange: (next: boolean) => {
          onOpenChange(next);
        },
      })}
    >
      <Base.Trigger ref={trigger} render={button} />
      <MenuPopup {...rest} anchor={trigger} />
    </Base.Root>
  );
}

/** Элемент или точка экрана */
type Anchor = Element | { getBoundingClientRect: () => DOMRect };
/** Меню у места без своей кнопки: у ячейки таблицы. */
export function MenuAt({
  onClose,
  ...rest
}: Omit<Props, "button"> & { anchor: Anchor; gap?: number; onClose: () => void }) {
  return (
    <Base.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <MenuPopup {...rest} />
    </Base.Root>
  );
}

// Меню не помещается ни под кнопкой, ни над ней — встаёт у верхнего края окна
const SHIFT = {
  top: "0 max(0px, 100% - var(--available-height))",
  bottom: "0 max(var(--available-height) - 100vh + 16px, min(0px, (var(--available-height) - 100%) * 1000))",
};
export function MenuPopup({
  items,
  side = "bottom",
  align = "start",
  anchor,
  choice,
  look = "tree",
  gap = side === "inline-end" && choice ? 12 : 4,
}: Omit<Props, "button" | "choice"> & {
  anchor?: Anchor | RefObject<Element | null> | undefined;
  choice?: string | undefined;
  gap?: number;
}) {
  return (
    <Base.Portal>
      <Base.Positioner
        anchor={anchor}
        side={side}
        align={align}
        // Меню выше места над кнопкой не уходит за край окна, а закрывает кнопку
        sideOffset={({ side: at, positioner }) => {
          const el = anchor && "current" in anchor ? anchor.current : anchor;
          return at === "top" && el ? Math.min(gap, el.getBoundingClientRect().top - positioner.height - 8) : gap;
        }}
        collisionPadding={8}
        collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "none" }}
        style={{ zIndex: 70 }}
      >
        <Base.Popup
          id={choice}
          className={choice ? "filt-pop status-pop open" : LOOKS[look].popup}
          style={({ side: at }) => ({
            position: "static",
            outline: "none",
            ...((at === "top" || at === "bottom") && { translate: SHIFT[at] }),
            ...(choice === "domainPop" && { width: 260 }),
          })}
        >
          <WindowFrom />
          <Entries items={items} look={look} />
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  );
}

function Entries({ items, look }: Pick<Props, "items"> & { look: keyof typeof LOOKS }) {
  return (typeof items === "function" ? items() : items).map((item) => <Entry key={item.id} item={item} look={look} />);
}

function Entry({ item, look }: { item: MenuEntry; look: keyof typeof LOOKS }) {
  const css = LOOKS[look];
  if ("gap" in item)
    return item.label ? <div className={css.head}>{item.label}</div> : <Base.Separator className={css.gap} />;
  const { label, className, danger, disabled = false, main, hint, checked, title, onPick } = item;
  const choice = checked !== undefined && { role: "menuitemradio", "aria-checked": checked };
  return (
    <Base.Item
      className={[css.item, className, danger && css.danger, main && "tctx-default", checked && "on"]
        .filter(Boolean)
        .join(" ")}
      disabled={disabled}
      title={hint ?? title}
      render={<button type="button" disabled={disabled} {...choice} />}
      nativeButton
      // Недоступный пункт держит фокус, поэтому :disabled у него нет
      {...(disabled && { style: { opacity: 0.45, color: "var(--one-fg-disabled)" } })}
      onClick={onPick}
    >
      {label}
    </Base.Item>
  );
}
