import { queryOptions } from "@tanstack/react-query";
import { listSchedules } from "./api/gen/contract";
import type { ScheduleWrite } from "./api/gen/contract.schemas";

/** Расписания: их читают и раздел автоматизации, и карточки. */
export const schedulesQuery = queryOptions({
  queryKey: ["schedules"],
  queryFn: async () => (await listSchedules()).items,
});

const pad = (n: number) => String(n).padStart(2, "0");
/** Дата как день календаря, без часового пояса. */
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Новое расписание: рабочие дни. */
export const blankSchedule = (name: string, today: Date): ScheduleWrite => ({
  name,
  kind: "week",
  week: Array.from({ length: 7 }, (_, i) => (i < 5 ? [["08:00", "20:00"]] : [])),
  overrides: [],
  valid: { from: "", to: "" },
  cycle: { length: 4, start: iso(today), days: Array.from({ length: 4 }, () => []) },
  dates: [],
  astro: { window: "night", offsetStartMin: 0, offsetEndMin: 0, lat: 55.75, lon: 37.62, utcOffsetHours: 3 },
  owner: null,
});
