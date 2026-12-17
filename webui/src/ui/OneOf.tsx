import type { ReactNode } from "react";
import "./grow.css";

/** Один из текстов на месте, которого хватает самому длинному: смена текста ничего не двигает. */
export function OneOf<K extends string>({ show, of }: { show: K; of: Readonly<Record<K, ReactNode>> }) {
  return (
    <div className="one-of">
      {(Object.keys(of) as K[]).map((key) => (
        <div key={key} className={key === show ? "on" : ""} aria-hidden={key !== show}>
          {of[key]}
        </div>
      ))}
    </div>
  );
}
