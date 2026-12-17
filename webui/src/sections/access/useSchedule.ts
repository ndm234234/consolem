import { useCallback } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { Catalog } from "./model";
import { partsOf } from "./schedulePeriod";
import { useLabel } from "./useWords";

/** Название дня недели: 1 — понедельник. */
export function useWeekday() {
  const { formatDate } = useIntl();
  return useCallback(
    // 1 января 2024 — понедельник
    (day: number) => formatDate(Date.UTC(2024, 0, day), { weekday: "short", timeZone: "UTC" }),
    [formatDate],
  );
}
export function useScheduleText() {
  const t = useT();
  const weekday = useWeekday();
  const label = useLabel();
  return useCallback(
    ({ every, at, days, tz, enabled = true, periodMinutes }: Catalog["schedule"]) => {
      if (!enabled) return t("ldap.auto.off");
      if (periodMinutes) return t("ldap.auto.every", partsOf(periodMinutes)).trim();
      const list = days.toSorted((a, b) => a - b).map(weekday);
      return t("access.scheduleText", {
        days: every === "day" ? t("access.everyDay") : list.join(", "),
        at,
        tz: label("city", tz),
      });
    },
    [t, weekday, label],
  );
}
