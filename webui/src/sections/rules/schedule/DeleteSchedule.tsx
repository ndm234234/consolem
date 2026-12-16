import { useQueryClient } from "@tanstack/react-query";
import { deleteSchedule } from "../../../core/api/gen/contract";
import type { Schedule } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { scheduleDelete } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { nav } from "../../../core/nav/nav";
import { Confirm } from "../../../ui/Confirm";
import { toast } from "../../../ui/toasts";
import { schedulesQuery } from "../../../core/schedules";
import { useAct, useLists, useScheduleRoles } from "../queries";
import { pageOption, pagePlace } from "../../../core/nav/rulesPage";
import { useScheduleText } from "./useScheduleText";
import { usesOf } from "./uses";

/** Удалить расписание: где используется и что изменится; потом отсчёт. */
export function DeleteSchedule({ schedule: s, onClose }: { schedule: Schedule; onClose: () => void }) {
  const t = useT();
  const text = useScheduleText();
  const client = useQueryClient();
  const { rules, modes, schedules } = useLists();
  // Роли перечитываем: их могли изменить в разделе «Права», а от ответа зависит, кто не сможет войти
  const { roles, busy, unread, retry } = useScheduleRoles({ fresh: true });
  const act = useAct();
  const all = usesOf(s.id, rules, modes, roles);
  const uses = all.flatMap((u) => (u.type === "role" ? [] : [{ ...u, type: u.type }]));
  const held = all.filter((u) => u.type === "role");
  const list = { n: held.length, list: held.map((u) => `«${u.name}»`).join(", ") };
  // Без встроенного «Никогда» сервер роль без расписания не оставит и удалять откажется
  const stuck = held.length > 0 && !schedules.some((x) => x.builtin && x.kind === "never");
  const commit = async () => {
    const fresh = client.getQueryData(schedulesQuery.queryKey)?.find((x) => x.id === s.id) ?? s;
    const { place, go } = nav.getState();
    const here = place.app === "rules" && place.option === pageOption({ type: "schedule", id: s.id });
    const res = await act(["schedules", "rules", "modes", "modeCurrent", "access"], () =>
      deleteSchedule(s.id, ifMatch(fresh.version)),
    );
    if (!res) return;
    toast(t("rules.sch.deleted"));
    if (here) go(pagePlace({ type: "overview" }));
  };
  return (
    <Confirm
      danger
      title={t("rules.sch.deleteTitle")}
      action={t("rules.deleteDo", { n: 1 })}
      count={1}
      off={busy ? t("access.role.sch.checking") : stuck ? t("access.role.sch.held", list) : undefined}
      warn={held.length ? t(stuck ? "access.role.sch.held" : "access.role.sch.delete", list) : undefined}
      onConfirm={() => scheduleDelete([s.id], `«${s.name}»`, () => void commit())}
      onClose={onClose}
    >
      <p>{t("rules.deleteLoss")}</p>
      <ul className="bk-del">
        <li>{`«${s.name}» — ${text.full(s)}`}</li>
      </ul>
      {uses.length ? (
        <>
          <p>{t("rules.sch.deleteUses")}</p>
          <ul className="bk-del">
            {uses.map((u) => (
              <li key={u.id}>{t(`rules.sch.deleteUse.${u.type}`, { name: u.name })}</li>
            ))}
          </ul>
        </>
      ) : (
        !held.length && !unread && <p>{t(busy ? "access.role.sch.checking" : "rules.sch.deleteFree")}</p>
      )}
      {unread && (
        <p>
          {t("access.role.sch.unread")}{" "}
          {retry && (
            <button type="button" className="lk lk-act" onClick={retry}>
              {t("common.retry")}
            </button>
          )}
        </p>
      )}
      <p>{t("rules.sch.deleteStays")}</p>
    </Confirm>
  );
}
