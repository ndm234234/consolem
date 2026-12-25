import { useT } from "../../core/i18n/I18n";
import { useWord } from "../../core/i18n/useWord";

/** Дни недели словами: «каждый день», «пн–пт», «сб, вс». */
export function useDays() {
  const t = useT();
  const word = useWord();
  return (list: readonly number[]) => {
    const sorted = [...list].sort((a, b) => a - b);
    if (!sorted.length) return "—";
    if (sorted.length === 7) return t("rules.sum.daily");
    return sorted.join() === "1,2,3,4,5"
      ? t("rules.sum.workdays")
      : sorted.map((d) => word(`rules.dow.${d}`, "")).join(", ");
  };
}
