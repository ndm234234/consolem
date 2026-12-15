import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createDayGroup, deleteDayGroup, putDayGroup } from "../../../core/api/gen/contract";
import type { DayGroup, DayGroupWrite } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { scheduleDelete, usePending } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { todayIso, wallDate } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { PageHead } from "../parts";
import { dayGroupsQuery, useAct, useInTurn, useLists } from "../queries";
import { useNow } from "../../../core/now";
import { usePage, useView } from "../view";
import { GroupRule } from "./GroupRule";
import { nextDays } from "./math";
import { useScheduleText } from "./useScheduleText";
import { useAsked } from "../work/create";

const KEYS = ["dayGroups", "schedules", "modeCurrent", "rules"];
const bodyOf = ({ name, rules }: DayGroup): DayGroupWrite => ({ name, rules });

/** «Особые дни»: группы дат, общие для всех расписаний. Правка — сразу, с «Отменить». */
export function DaysPage() {
  const t = useT();
  const { can } = useSystem();
  const { groups } = useLists();
  const act = useAct();
  const [fresh, setFresh] = useState("");
  const add = async () => {
    const rules: DayGroupWrite["rules"] = [{ type: "range", from: todayIso(), to: "", yearly: false }];
    const res = await act(KEYS, () => createDayGroup({ name: t("rules.days.new"), rules }));
    if (!res) return;
    const { id, version, name } = res.value;
    setFresh(id);
    const undo = async () => {
      if (await act(KEYS, () => deleteDayGroup(id, ifMatch(version)))) toast(t("rules.undone"));
    };
    toast(t("rules.days.added", { name }), { label: t("common.undo"), run: () => void undo() });
  };
  useAsked({ type: "days" }, () => void add());
  return (
    <>
      <PageHead under={t("rules.schedules")} title={t("rules.days")} sub={t("rules.days.sub")} />
      <div className="sc">
        {groups.map((g) => (
          <GroupCard key={g.id} group={g} fresh={g.id === fresh} />
        ))}
        {can("createDayGroup") && (
          <div className="rl-foot">
            <Button small onClick={() => void add()}>
              <Icon name="plus" />
              {t("rules.days.group")}
            </Button>
          </div>
        )}
        <p className="sub">{t("rules.days.hint")}</p>
      </div>
    </>
  );
}

/** fresh — только что добавлена: сразу назвать. */
function GroupCard({ group: g, fresh }: { group: DayGroup; fresh: boolean }) {
  const t = useT();
  const text = useScheduleText();
  const client = useQueryClient();
  const { can } = useSystem();
  const { schedules } = useLists();
  const { open } = usePage();
  const inTurn = useInTurn();
  const act = useAct();
  const pending = usePending(g.id);
  const now = useNow(30_000);
  const [deleting, setDeleting] = useState(false);
  const editable = can("putDayGroup") && !pending;
  const uses = schedules.filter((s) => s.overrides.some((o) => o.dayGroupId === g.id));
  const what = (s: (typeof uses)[number]) =>
    s.overrides
      .filter((o) => o.dayGroupId === g.id)
      .map(text.special)
      .join(", ");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!fresh) return;
    input.current?.scrollIntoView({ block: "center" });
    input.current?.select();
  }, [fresh]);
  const card = useRef<HTMLDivElement>(null);
  const shown = useView((s) => s.dayGroup) === g.id;
  useEffect(() => {
    if (shown) card.current?.scrollIntoView({ block: "center" });
  }, [shown]);
  const latest = () => client.getQueryData(dayGroupsQuery.queryKey)?.find((x) => x.id === g.id) ?? g;
  type Edit = (was: DayGroup) => Partial<DayGroupWrite>;
  const save = (edit: Edit, what: "name" | "add" | "drop" | "dates") => inTurn(() => put(edit, what));
  const put = async (edit: Edit, what: "name" | "add" | "drop" | "dates") => {
    const was = latest();
    const res = await act(KEYS, () => putDayGroup(g.id, { ...bodyOf(was), ...edit(was) }, ifMatch(was.version)));
    if (!res) return;
    const undo = async () => {
      if (await act(KEYS, () => putDayGroup(g.id, bodyOf(was), ifMatch(res.value.version)))) toast(t("rules.undone"));
    };
    toast(t("rules.days.saved", { name: res.value.name, what }), { label: t("common.undo"), run: () => void undo() });
  };
  const commit = async () => {
    if (await act(KEYS, () => deleteDayGroup(g.id, ifMatch(latest().version)))) toast(t("rules.days.deleted"));
  };
  const add = (rule: DayGroupWrite["rules"][number]) => void save((was) => ({ rules: [...was.rules, rule] }), "add");
  return (
    <div
      ref={card}
      className={["card sch-grp", pending && "pending", shown && "acc-flash"].filter(Boolean).join(" ")}
      role="group"
      aria-label={g.name}
    >
      <div className="ch sch-gh">
        <input
          key={g.name}
          ref={input}
          type="text"
          aria-label={t("rules.days.name")}
          defaultValue={g.name}
          disabled={!editable}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (!name) e.target.value = g.name;
            else if (name !== g.name) void save(() => ({ name }), "name");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        {can("deleteDayGroup") && (
          <Button small disabled={!!pending} onClick={() => setDeleting(true)}>
            {t("rules.delete")}
          </Button>
        )}
      </div>
      <div className="cb">
        {g.rules.map((r, i) => (
          <GroupRule
            key={`${i}${JSON.stringify(r)}`}
            rule={r}
            n={i + 1}
            onChange={
              editable
                ? (next) =>
                    void (next
                      ? save((was) => ({ rules: was.rules.with(i, next) }), "dates")
                      : save((was) => ({ rules: was.rules.toSpliced(i, 1) }), "drop"))
                : null
            }
          />
        ))}
        {!g.rules.length && <p className="sub">{t("rules.days.noDates")}</p>}
        {editable && (
          <div className="rl-foot">
            <Button small onClick={() => add({ type: "range", from: todayIso(), to: "", yearly: false })}>
              <Icon name="plus" />
              {t("rules.days.addRange")}
            </Button>
            <Button small onClick={() => add({ type: "ord", nth: 2, dow: 7, month: 5 })}>
              <Icon name="plus" />
              {t("rules.days.addOrd")}
            </Button>
          </div>
        )}
        <p className="sub">
          {t("rules.days.next", { list: nextDays(g, 5, wallDate(now)).map(text.shortDate).join(", ") || "—" })}
        </p>
        <p className="sub">
          {t(uses.length ? "rules.days.uses" : "rules.days.noUses")}
          {uses.map((s, i) => (
            <span key={s.id}>
              {i > 0 ? ", " : " "}
              <button type="button" className="lk" onClick={() => open({ type: "schedule", id: s.id })}>
                {s.name}
              </button>
              {` (${what(s)})`}
            </span>
          ))}
          {pending && ` · ${t("rules.days.deleting")}`}
        </p>
      </div>
      {deleting && (
        <Confirm
          title={t("rules.days.deleteTitle")}
          action={t("rules.deleteDo", { n: 1 })}
          count={1}
          onConfirm={() => scheduleDelete([g.id], `«${g.name}»`, () => void commit())}
          onClose={() => setDeleting(false)}
        >
          <p>{t("rules.deleteLoss")}</p>
          <ul className="bk-del">
            <li>{`«${g.name}» — ${text.days(g)}`}</li>
          </ul>
          <p>{t(uses.length ? "rules.days.deleteUses" : "rules.days.unused")}</p>
          {uses.length > 0 && (
            <ul className="bk-del">
              {uses.map((s) => (
                <li key={s.id}>{`«${s.name}» — ${what(s)}`}</li>
              ))}
            </ul>
          )}
          <p>{t("rules.days.deleteStays")}</p>
        </Confirm>
      )}
    </div>
  );
}
