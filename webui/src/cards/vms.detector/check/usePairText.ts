import { useT } from "../../../core/i18n/I18n";
import type { Compared } from "./usePair";

/** Вывод словами: что принесут новые настройки. */
export function usePairText() {
  const t = useT();
  return ({ items, tallies: { gone, added }, need }: Compared): string => {
    if (!items.length) return t("cmp.nothing");
    if (!gone.found && !added.found) return t("cmp.v.equal");
    if (need) return t("cmp.need", { n: need });
    const good = gone.no > 0 || added.yes > 0;
    const bad = gone.yes > 0 || added.no > 0;
    if (!good && !bad) return t("cmp.need", { n: 1 });
    const what = good && bad ? "mixed" : good ? "good" : "bad";
    return t(`cmp.v.${!added.found ? "gone" : !gone.found ? "added" : "both"}.${what}`);
  };
}
