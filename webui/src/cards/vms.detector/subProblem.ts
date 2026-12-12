import type { useT } from "../../core/i18n/I18n";
import type { Values } from "../../form/detectors/family";

/** «Множество объектов»: начало диапазона больше конца и число выше trackedObjectsMax детектора. */
export function multiRange(values: Values, cap: number | null) {
  const from = typeof values["minObjects"] === "number" ? values["minObjects"] : 1;
  const to = typeof values["maxObjects"] === "number" ? values["maxObjects"] : undefined;
  return {
    from,
    to,
    bad: to !== undefined && from > to,
    over: cap !== null && (from > cap || (to ?? 0) > cap),
  };
}

/** Предел детектора: целое trackedObjectsMax, иначе предела нет. */
export const capOf = (tracked: unknown): number | null =>
  typeof tracked === "number" && Number.isInteger(tracked) ? tracked : null;

/** Почему «Применить» не пускает правки поддетекторов, как старая dwSubProblem; null — можно. */
export function subProblem(
  subs: readonly { values: Values }[],
  tracked: unknown,
  t: ReturnType<typeof useT>,
): string | null {
  const cap = capOf(tracked);
  const multi = subs.filter((s) => s.values["subdetectorKind"] === "multi").map((s) => multiRange(s.values, cap));
  if (multi.some((r) => r.bad)) return t("det.sub.rangeBad");
  if (cap !== null && multi.some((r) => r.over)) return t("det.sub.capFix", { n: cap });
  return null;
}
