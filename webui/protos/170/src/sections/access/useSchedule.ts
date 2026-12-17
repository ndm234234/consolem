import { useCallback } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { Catalog } from "./model";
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
    ({ every, at, days, tz }: Catalog["schedule"]) => {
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

const DAY = 24 * 60 * 60_000;
/** Ближайший запуск по расписанию, по часам его пояса: «2026-12-09T03:00». */
export function nextRun({ every, at, days, tz }: Catalog["schedule"], now: Date): string | null {
  const clock = (time: number) => new Date(time).toLocaleString("sv-SE", { timeZone: tz }).replace(" ", "T");
  for (let i = 0; i <= 7; i++) {
    const day = clock(now.getTime() + i * DAY).slice(0, 10);
    const weekday = new Date(day).getUTCDay() || 7;
    const run = `${day}T${at}`;
    if ((every === "day" || days.includes(weekday)) && run > clock(now.getTime())) return run;
  }
  return null;
}
