import { useEffect, useState } from "react";
import type { Schedule } from "../../../core/api/gen/contract.schemas";
import { usePending } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { nav } from "../../../core/nav/nav";
import { wallDate, wallNow } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { ButtonChevron } from "../../../ui/Chevron";
import { openDialogs } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { Menu, type MenuEntry } from "../../../ui/Menu";
import { toast } from "../../../ui/toasts";
import { LeaveGuard, PageHead } from "../parts";
import { useLists } from "../queries";
import { asTree } from "../RuleRow";
import { useNow } from "../../../core/now";
import { pagePlace } from "../../../core/nav/rulesPage";
import { usePage, view } from "../view";
import { CalendarCard } from "./CalendarCard";
import { DeleteSchedule } from "./DeleteSchedule";
import { MainCard } from "./MainCard";
import { blankSchedule } from "../../../core/schedules";
import { isActive, NAME_MAX, writeOf } from "./math";
import { SpecialDays } from "./SpecialDays";
import { useScheduleDraft, useUndoKeys } from "./useScheduleDraft";
import { useSaveSchedule } from "./useSaveSchedule";
import { useScheduleText } from "./useScheduleText";
import { UsesCard } from "./UsesCard";
import { ValidCard } from "./ValidCard";

/** Страница расписания: черновик до «Сохранить»; null — новое. */
export function SchedulePage({ schedule }: { schedule: Schedule | null }) {
  const t = useT();
  const text = useScheduleText();
  const { can } = useSystem();
  const { groups, all: rules, schedules } = useLists();
  const { open } = usePage();
  const write = useSaveSchedule();
  const now = wallDate(useNow(30_000));
  const pending = usePending(schedule?.id ?? "");
  const [first] = useState(() => (schedule ? writeOf(schedule) : blankSchedule(t("rules.sch.newName"), wallNow())));
  const { draft, base, setBase, dirty } = useScheduleDraft(schedule, first);
  useUndoKeys(draft, () => openDialogs.getState().count === 0);
  const s = draft.value;
  const builtin = schedule?.builtin ?? false;
  const editable = !builtin && !pending && can(schedule ? "putSchedule" : "createSchedule");
  const onChange = editable ? draft.set : null;
  const [deleting, setDeleting] = useState(false);
  const id = schedule?.id;
  useEffect(() => {
    if (id !== undefined) view.setState({ schedule: id });
  }, [id]);
  useEffect(() => {
    if (id !== undefined) return;
    view.setState({ newSchedule: s });
    return () => view.setState({ newSchedule: null });
  }, [id, s]);

  const save = async () => {
    const value = await write(base, s);
    if (!value) return;
    nav.setState({ guard: null });
    if (base) {
      setBase(value);
      draft.reset(writeOf(value));
    } else nav.getState().go(pagePlace({ type: "schedule", id: value.id }));
  };
  const cancel = () => {
    if (base) {
      draft.reset(writeOf(base));
      toast(t("rules.sch.dropped"));
      return;
    }
    nav.setState({ guard: null });
    const last = schedules.find((x) => x.id === view.getState().schedule) ?? schedules[0];
    open(last ? { type: "schedule", id: last.id } : { type: "overview" });
  };
  const copy = async (from: Schedule) => {
    const suffix = t("rules.copyName", { name: "" });
    const name =
      Array.from(from.name)
        .slice(0, NAME_MAX - suffix.length)
        .join("") + suffix;
    const blank = blankSchedule(name, wallNow());
    const body = !from.builtin
      ? { ...writeOf(from), name, owner: null }
      : from.kind === "never"
        ? { ...blank, week: blank.week.map(() => []) }
        : { ...blank, kind: from.kind };
    const value = await write(null, body);
    if (!value) return;
    nav.setState({ guard: null });
    open({ type: "schedule", id: value.id });
  };
  const share = (x: Schedule) =>
    void write(x, { ...writeOf(x), owner: null }, () => t("rules.sch.sharedDone", { name: x.name }));
  const owner = s.owner && (rules.find((r) => r.id === s.owner?.id)?.name ?? t("rules.goneRule"));
  const canShare = editable && base?.owner;
  const more = (x: Schedule): MenuEntry[] => [
    ...(can("createSchedule")
      ? [
          {
            id: "copy",
            label: t("rules.duplicate"),
            disabled: !!pending,
            onPick: () => (dirty && editable ? nav.setState({ held: () => void copy(x) }) : void copy(x)),
          },
        ]
      : []),
    ...(canShare ? [{ id: "share", label: t("rules.sch.share"), onPick: () => share(x) }] : []),
    ...(can("deleteSchedule")
      ? [
          { id: "gap", gap: true as const },
          {
            id: "delete",
            label: t("rules.delete"),
            disabled: builtin || !!pending,
            onPick: () => setDeleting(true),
          },
        ]
      : []),
  ];
  const active = isActive(s, groups, now);
  return (
    <>
      <PageHead
        under={t("rules.schedules")}
        title={
          <>
            {s.name || t("rules.sch.noName")}{" "}
            {((dirty && editable) || builtin) && (
              <span className="draft-chip rl-chip">
                {t(builtin ? "rules.sch.builtin" : base ? "rules.sch.unsaved" : "rules.sch.unsavedNew")}
              </span>
            )}
          </>
        }
        sub={t("rules.sch.sub", { text: text.full(s), active: active ? "yes" : "no" })}
        actions={
          <>
            {can("createSchedule") && (
              <Button onClick={() => open({ type: "newSchedule" })}>
                <Icon name="plus" />
                {t("rules.sch")}
              </Button>
            )}
            {editable && (
              <>
                <Button disabled={!dirty} onClick={cancel}>
                  {t(base ? "rules.sch.cancel" : "rules.sch.drop.new")}
                </Button>
                <Button primary disabled={!dirty} onClick={() => void save()}>
                  {t(base ? "rules.sch.save" : "rules.sch.create")}
                </Button>
              </>
            )}
            {schedule && more(schedule).length > 0 && (
              <Menu
                items={asTree(more(schedule))}
                align="end"
                button={
                  <button type="button" className="btn">
                    {t("common.more")}
                    <ButtonChevron />
                  </button>
                }
              />
            )}
          </>
        }
      />
      <div className="sc">
        <div className="sch-ed">
          {builtin && <div className="nt">{t("rules.sch.builtinNote")}</div>}
          {pending && <div className="nt err">{t("rules.sch.pending")}</div>}
          {owner && (
            <div className="nt">
              {s.owner?.kind === "rule" ? t("rules.sch.localNote", { name: owner }) : t("rules.sch.localWindow")}
              {canShare && (
                <>
                  {" "}
                  <button type="button" className="lk lk-act" onClick={() => share(base)}>
                    {t("rules.sch.share")}
                  </button>
                </>
              )}
            </div>
          )}
          <MainCard schedule={s} now={now} steps={draft} builtin={builtin} focusName={!schedule} onChange={onChange} />
          <SpecialDays schedule={s} now={now} onChange={onChange} />
          <CalendarCard schedule={s} now={now} />
          <ValidCard valid={s.valid} onChange={onChange && ((valid) => onChange({ ...s, valid }))} />
          {schedule && <UsesCard id={schedule.id} links />}
        </div>
      </div>
      <LeaveGuard dirty={dirty && editable}>
        <p>{t(base ? "rules.leave.schedule" : "rules.leave.newSchedule", { name: s.name })}</p>
      </LeaveGuard>
      {deleting && schedule && <DeleteSchedule schedule={schedule} onClose={() => setDeleting(false)} />}
    </>
  );
}
