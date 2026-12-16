import { useState } from "react";
import type { Schedule, ScheduleWrite } from "../../../core/api/gen/contract.schemas";
import { usePending } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { wallDate } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dialog } from "../../../ui/Dialog";
import { useLists, useScheduleRoles } from "../queries";
import { useNow } from "../../../core/now";
import { usePage } from "../view";
import { CalendarCard } from "./CalendarCard";
import { MainCard } from "./MainCard";
import { writeOf } from "./math";
import { SpecialDays } from "./SpecialDays";
import { useScheduleDraft, useUndoKeys } from "./useScheduleDraft";
import { useSaveSchedule } from "./useSaveSchedule";
import { UsesCard } from "./UsesCard";
import { usesOf, type Use } from "./uses";
import { ValidCard } from "./ValidCard";

type Props = {
  /** Откуда открыли: об этом месте не предупреждаем */
  from?: Pick<Use, "type" | "id">;
  onClose: () => void;
} & (
  | { schedule: Schedule; onSaved?: (s: Schedule) => void }
  /** Новое: на сервере его ещё нет */
  | { schedule: null; first: ScheduleWrite; onSaved: (s: Schedule) => void }
);
/** Расписание в окне, прямо там, где его выбирают. */
export function ScheduleDialog(props: Props) {
  const { schedule, from, onClose, onSaved } = props;
  const t = useT();
  const { can } = useSystem();
  const { rules, modes } = useLists();
  const { roles } = useScheduleRoles();
  const { open } = usePage();
  const write = useSaveSchedule();
  const now = wallDate(useNow(30_000));
  const pending = usePending(schedule?.id ?? "");
  const { draft, base, dirty } = useScheduleDraft(schedule, props.schedule ? writeOf(props.schedule) : props.first);
  // Что сделать, когда закроют без сохранения
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  useUndoKeys(draft, () => leaving === null);
  const s = draft.value;
  const builtin = schedule?.builtin ?? false;
  const editable = !builtin && !pending && can(schedule ? "putSchedule" : "createSchedule");
  const onChange = editable ? draft.set : null;
  const others = usesOf(schedule?.id ?? "", rules, modes, roles).filter(
    (u) => u.type !== from?.type || u.id !== from.id,
  );
  const leave = (go: () => void) => {
    const end = () => {
      onClose();
      go();
    };
    if (dirty && editable) setLeaving(() => end);
    else end();
  };
  const close = () => leave(() => undefined);
  const save = async () => {
    setBusy(true);
    const value = await write(base, s);
    setBusy(false);
    if (!value) return;
    onClose();
    onSaved?.(value);
  };
  const name = s.name || t("rules.sch.noName");
  return (
    <>
      <Dialog
        className="sch-box"
        title={
          <>
            {`${t(schedule ? "rules.sch" : "rules.sch.newName")} «${name}»`}
            {schedule && dirty && (
              <>
                {" "}
                <span className="draft-chip rl-chip">{t("rules.sch.unsaved")}</span>
              </>
            )}
          </>
        }
        onClose={close}
        foot={
          <>
            {schedule && (
              <button
                type="button"
                className="lk lk-act sch-dlg-lib"
                onClick={() => leave(() => open({ type: "schedule", id: schedule.id }))}
              >
                {t("rules.sch.toLibrary")}
              </button>
            )}
            <span style={{ flex: 1 }} />
            <Button onClick={close}>{t(editable ? "common.cancel" : "common.close")}</Button>
            {editable && (
              <Button primary busy={busy} onClick={() => void save()}>
                {t(schedule ? "rules.sch.save" : "rules.sch.create")}
              </Button>
            )}
          </>
        }
      >
        <div>
          {schedule && editable && !s.owner && others.length > 0 && (
            <div className="nt">
              {t(from ? "rules.sch.sharedHere" : "rules.sch.sharedNote", {
                n: others.length,
                list: others.map((u) => t(`rules.sch.use.${u.type}`, { name: u.name })).join(", "),
              })}
              {from?.type === "rule" && ` ${t("rules.sch.onlyHere")}`}
            </div>
          )}
          {builtin && <div className="nt">{t("rules.sch.builtinNote")}</div>}
          {pending && <div className="nt err">{t("rules.sch.pending")}</div>}
          {s.owner && (
            <div className="nt">
              {s.owner.kind === "rule"
                ? t("rules.sch.localNote", {
                    name: rules.find((r) => r.id === s.owner?.id)?.name ?? t("rules.goneRule"),
                  })
                : t("rules.sch.localWindow")}
            </div>
          )}
          <MainCard schedule={s} now={now} steps={draft} builtin={builtin} focusName={!schedule} onChange={onChange} />
          <SpecialDays schedule={s} now={now} leave={leave} onChange={onChange} />
          <CalendarCard schedule={s} now={now} />
          <ValidCard valid={s.valid} onChange={onChange && ((valid) => onChange({ ...s, valid }))} />
          {schedule && <UsesCard id={schedule.id} />}
        </div>
      </Dialog>
      {leaving && (
        <Confirm
          title={t(schedule ? "rules.sch.close" : "rules.sch.closeNew")}
          action={t(schedule ? "rules.sch.closeDo" : "rules.sch.drop.new")}
          cancel={t("rules.sch.back")}
          onConfirm={leaving}
          onClose={() => setLeaving(null)}
        >
          <p>{t(schedule ? "rules.sch.closeText" : "rules.sch.closeNewText", { name: s.name })}</p>
        </Confirm>
      )}
    </>
  );
}
