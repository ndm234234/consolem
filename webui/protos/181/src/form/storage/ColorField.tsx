import { useId, useRef, type KeyboardEvent } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Icon } from "../../ui/Icon";
import { PALETTE, colorOf, paletteName } from "./colors";
import "./storage181.css";

interface Item {
  /** null — «Без цвета» */
  color: string | null;
  label: string;
}

interface Props {
  /** Цвет в черновике */
  value: unknown;
  /** Цвет на сервере: чужой цвет вне палитры остаётся в выборе, пока человек выбирает другой */
  saved?: unknown;
  disabled?: boolean;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string;
  hint?: MessageKey;
  onChange: (color: string | null) => void;
}
/** Выбор цвета хранилища: палитра из восьми цветов и «Без цвета». Стрелки двигают выбор, как у радиокнопок. */
export function ColorField({
  value,
  saved,
  disabled = false,
  field = "color",
  hint = "arc.color.hint",
  onChange,
}: Props) {
  const t = useT();
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = colorOf(value);
  const own = [colorOf(saved), current].filter(
    (c, i, all): c is string => c !== null && paletteName(c) === null && all.indexOf(c) === i,
  );
  const items: Item[] = [
    { color: null, label: t("arc.color.none") },
    ...PALETTE.map((color) => ({ color, label: t(paletteName(color) ?? "arc.color.none") })),
    ...own.map((color) => ({ color, label: t("arc.color.custom", { color }) })),
  ];
  const at = Math.max(
    0,
    items.findIndex((i) => i.color === current),
  );
  // Тот же цвет — не правка; прежний цвет возвращаем так, как его записал сервер
  const pick = (color: string | null) => {
    if (color === current) return;
    onChange(color !== null && typeof saved === "string" && colorOf(saved) === color ? saved : color);
  };
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step === undefined || disabled) return;
    e.preventDefault();
    const next = (at + step + items.length) % items.length;
    refs.current[next]?.focus();
    pick(items[next]?.color ?? null);
  };
  return (
    <div className="clr" data-field={field}>
      <label id={id}>{t("arc.color")}</label>
      <div
        className="clr-row"
        role="radiogroup"
        aria-labelledby={id}
        aria-disabled={disabled || undefined}
        onKeyDown={move}
      >
        {items.map(({ color, label }, i) => (
          <button
            key={color ?? "none"}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            className={["clr-sw", color === null && "clr-none", i === at && "on"].filter(Boolean).join(" ")}
            aria-checked={i === at}
            aria-label={label}
            title={label}
            tabIndex={i === at ? 0 : -1}
            disabled={disabled}
            style={color === null ? undefined : { backgroundColor: color }}
            onClick={() => pick(color)}
          >
            {i === at && (
              <span className="clr-tick">
                <Icon name="check" size={12} />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="bk-hint">{t(hint)}</div>
    </div>
  );
}

/** Цветной квадрат рядом с именем хранилища; нет цвета — нет квадрата. */
export function ColorDot({ color }: { color: string | null }) {
  return color === null ? null : <span className="clr-dot" aria-hidden="true" style={{ backgroundColor: color }} />;
}
