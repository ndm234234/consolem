import type { useT } from "../../core/i18n/I18n";

// Сервер хранит глубину архива в часах; 0 — без ограничения
const DAY = 24;
export type DepthUnit = "h" | "d";
/** Число и единица для поля: целые сутки — в днях, остальное — в часах. */
export const depthUnit = (hours: number): DepthUnit => (hours % DAY ? "h" : "d");
/** Число в единице. null — в этой единице значение не целое. */
export const depthIn = (hours: number, unit: DepthUnit): number | null =>
  unit === "h" ? hours : hours % DAY ? null : hours / DAY;
/** Введённое → часы. Пусто — без ограничения, null — не целое неотрицательное число. */
export function depthHours(text: string, unit: DepthUnit): number | null {
  const s = text.trim();
  if (!s) return 0;
  if (!/^\d+$/.test(s)) return null;
  const hours = Number(s) * (unit === "d" ? DAY : 1);
  return Number.isSafeInteger(hours) ? hours : null;
}
/** Глубина словами — одна и та же везде: «8 ч», «30 дн.», «без ограничения». */
export function depthText(hours: number, t: ReturnType<typeof useT>): string {
  if (!hours) return t("access.noLimit");
  const unit = depthUnit(hours);
  return t(`access.role.depth.${unit}`, { n: depthIn(hours, unit) ?? hours });
}
