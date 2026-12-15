import type { ReactNode } from "react";

interface Props {
  title: string;
  /** Рядом с заголовком */
  mark?: ReactNode;
  children: ReactNode;
}
/** Блок карточки: заголовок и содержимое. */
export function Card({ title, mark, children }: Props) {
  return (
    <section className="card" aria-label={title}>
      <div className="ch">
        {title} {mark}
      </div>
      <div className="cb">{children}</div>
    </section>
  );
}
