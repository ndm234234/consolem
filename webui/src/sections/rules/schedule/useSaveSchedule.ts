import { createSchedule, deleteSchedule, putSchedule } from "../../../core/api/gen/contract";
import type { Schedule, ScheduleWrite } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { useT } from "../../../core/i18n/I18n";
import { toast } from "../../../ui/toasts";
import { SCHEDULE_KEYS, useAct } from "../queries";
import { byDate, scheduleError, writeOf } from "./math";

/** Сохранить расписание; base — null у нового. Отказ и ошибка — уведомлением, после — «Отменить». */
export function useSaveSchedule() {
  const t = useT();
  const act = useAct();
  return async (
    base: Schedule | null,
    body: ScheduleWrite,
    done = (s: Schedule) => t(base ? "rules.sch.saved" : "rules.sch.created", { name: s.name }),
  ): Promise<Schedule | null> => {
    const error = scheduleError(body);
    if (error) {
      toast(t(`rules.sch.error.${error}`));
      return null;
    }
    const clean = { ...body, name: body.name.trim(), dates: byDate(body.dates) };
    const res = await act(SCHEDULE_KEYS, () =>
      base ? putSchedule(base.id, clean, ifMatch(base.version)) : createSchedule(clean),
    );
    if (!res) return null;
    const { value } = res;
    const undo = async () => {
      const back = await act<unknown>(SCHEDULE_KEYS, () =>
        base
          ? putSchedule(value.id, writeOf(base), ifMatch(value.version))
          : deleteSchedule(value.id, ifMatch(value.version)),
      );
      if (back) toast(t("rules.undone"));
    };
    toast(done(value), { label: t("common.undo"), run: () => void undo() });
    return value;
  };
}
