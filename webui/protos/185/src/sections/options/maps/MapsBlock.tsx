import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  title: string;
  action?: ReactNode;
  className?: string;
  /** Сюда пришли из поиска */
  lit?: boolean;
  children: ReactNode;
}
/** Карточка страницы карт. Группа с именем: у слоёв Google поля называются одинаково. */
export function MapsBlock({ title, action, className, lit = false, children }: Props) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (lit) box.current?.scrollIntoView({ block: "nearest" });
  }, [lit]);
  return (
    <div
      ref={box}
      className={["card", className, lit && "set-flash"].filter(Boolean).join(" ")}
      role="group"
      aria-labelledby={id}
    >
      <div className="ch">
        <span id={id}>{title}</span>
        {action}
      </div>
      <div className="cb">{children}</div>
    </div>
  );
}
