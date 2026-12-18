import { createContext } from "react";

/** Строка с галочкой на экране. Один человек может стоять в двух строках, поэтому у строки свой ключ. */
export interface PickRow {
  key: string;
  id: string;
}
/** Строки списка сверху вниз: по ним считает Shift. */
export const RowOrder = createContext<readonly PickRow[]>([]);

/** Строки от прошлой галочки до этой, включая обе. Прошлой на экране нет — только эта. */
export function between(rows: readonly PickRow[], from: string | null, to: PickRow): string[] {
  const at = (key: string | null) => {
    const exact = rows.findIndex((r) => r.key === key);
    return exact < 0 ? rows.findIndex((r) => r.id === key) : exact;
  };
  const a = at(from);
  const b = at(to.key);
  if (from === null || a < 0 || b < 0) return [to.id];
  return [...new Set(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id))];
}
