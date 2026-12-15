import type { ReactNode } from "react";

/** Заголовок колонки окна «Применить к другим». */
export function StepTitle({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="cp-h">
      <span className="cp-step">{n}</span>
      {children}
    </div>
  );
}
