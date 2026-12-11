import type { Point } from "../frame/geometry";

/** Куда идёт объект на кадре. */
export type Way = "lr" | "rl" | "tb" | "bt";
/** Куда идёт объект на кадре при направлении v у линии points: от стороны A к стороне B.
 * Сторона A — где (p1−p0)×(x−p0) < 0. Считаем в пикселях кадра 16:9. Нет линии или «в обе стороны» — null. */
export function wayOf(points: readonly Point[] | null | undefined, v: unknown): Way | null {
  const a = points?.[0];
  const b = points?.at(-1);
  if (!a || !b || points.length < 2 || (v !== "ab" && v !== "ba")) return null;
  const k = v === "ab" ? 1 : -1;
  const [mx, my] = [-(b[1] - a[1]) * 9 * k, (b[0] - a[0]) * 16 * k];
  if (!mx && !my) return null;
  if (Math.abs(mx) >= Math.abs(my)) return mx > 0 ? "lr" : "rl";
  return my > 0 ? "tb" : "bt";
}
