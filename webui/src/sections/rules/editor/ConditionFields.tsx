import { useState } from "react";
import type { Rule, RuleCondition } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useWord } from "../../../core/i18n/useWord";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNow } from "../../../core/now";
import { wallDate } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { useLists, useReference } from "../queries";
import { isActive } from "../schedule/math";
import { ScheduleDialog } from "../schedule/ScheduleDialog";
import { ScheduleSelect } from "../schedule/ScheduleSelect";
import { useScheduleText } from "../schedule/useScheduleText";
import type { RuleWords } from "../words";
import { GroupedSelect } from "./GroupedSelect";
import { TargetButton } from "./TargetButton";

/** Виды условий, которые понимает система, и новое условие такого вида. */
export function useConditionKinds() {
  const t = useT();
  const word = useWord();
  // Условие «режим» устарело: вместо него режим сам выключает правила
  const catalog = (useReference()?.ruleConditions ?? []).filter((x) => x.kind !== "mode");
  const first = useLists().schedules.find((x) => !x.builtin)?.id;
  return {
    options: catalog.map(({ kind, target }) => ({
      id: kind,
      label: word(`rules.cond.${kind}`, kind),
      group: t(kind === "time" ? "rules.cond.ofTime" : target ? "rules.cond.ofDevice" : "rules.stepg.other"),
    })),
    make: (kind: string): RuleCondition =>
      catalog.find((x) => x.kind === kind)?.target
        ? { kind, target: null, value: true }
        : { kind, ...(kind === "time" && first !== undefined && { scheduleId: first }) },
  };
}

interface Props {
  /** Номер условия */
  n: number;
  condition: RuleCondition;
  rule: Rule | null;
  /** Название правила в черновике */
  name: string;
  words: RuleWords;
  onChange: (c: RuleCondition) => void;
}
/** Условие: вид, расписание или объекты, состояние. */
export function ConditionFields({ n, condition: x, rule, name, words, onChange }: Props) {
  const t = useT();
  const word = useWord();
  const { options, make } = useConditionKinds();
  return (
    <>
      <div className="rl-f">
        <GroupedSelect
          label={t("rules.aria.condKind", { n })}
          value={x.kind}
          unknown={t("rules.absent", { name: word(`rules.cond.${x.kind}`, x.kind) })}
          options={options}
          onChange={(kind) => {
            const next = make(kind);
            // Устройство подходит и новому условию — остаётся, как в старой
            const keep = "target" in next && words.suits(x.target ?? null, words.conditionKinds(next.kind));
            onChange(keep ? { ...next, target: x.target ?? null } : next);
          }}
        />
      </div>
      {x.kind === "time" ? (
        <TimeFields n={n} condition={x} rule={rule} name={name} onChange={onChange} />
      ) : (
        <TargetButton
          target={x.target ?? null}
          kinds={words.conditionKinds(x.kind)}
          words={words}
          use="then"
          fromEvent={false}
          onChange={(target) => onChange({ ...x, target })}
        />
      )}
      {x.kind === "armed" && (
        <div className="rl-f">
          <select
            aria-label={t("rules.condState", { n })}
            value={x.value === false ? "no" : "yes"}
            onChange={(e) => onChange({ ...x, value: e.target.value === "yes" })}
          >
            <option value="yes">{t("rules.cond.armed.is.yes")}</option>
            <option value="no">{t("rules.cond.armed.is.no")}</option>
          </select>
        </div>
      )}
    </>
  );
}

/** Условие «Время»: расписание, его правка и что в нём сейчас. */
function TimeFields({ n, condition: c, rule, name, onChange }: Omit<Props, "words">) {
  const t = useT();
  const { can } = useSystem();
  const now = useNow(30_000);
  const { schedules, groups } = useLists();
  const { full } = useScheduleText();
  const [open, setOpen] = useState(false);
  const schedule = schedules.find((s) => s.id === c.scheduleId);
  const active = schedule && isActive(schedule, groups, wallDate(now));
  return (
    <>
      <div className="rl-f">
        <ScheduleSelect
          label={t("rules.aria.condSchedule", { n })}
          value={c.scheduleId ?? ""}
          rule={{ id: rule?.id ?? null, name }}
          onChange={(scheduleId) => onChange({ ...c, scheduleId })}
        />
      </div>
      {schedule && (
        <Button small onClick={() => setOpen(true)}>
          {t(schedule.builtin ? "rules.look" : "rules.edit")}
        </Button>
      )}
      <div className="sub rl-cond-sub">
        {schedule ? `${full(schedule)} · ${t(active ? "rules.nowOn" : "rules.nowOff")}` : t("rules.cond.gone")}
      </div>
      <div className="sub rl-cond-sub">
        {t(can("getModes") ? "rules.cond.timeHint" : "rules.cond.timeHint.noModes")}
      </div>
      {open && schedule && (
        <ScheduleDialog
          schedule={schedule}
          from={{ type: "rule", id: rule?.id ?? "" }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
