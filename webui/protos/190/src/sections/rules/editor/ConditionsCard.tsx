import { useState } from "react";
import type { Rule, RuleCondition, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useWord } from "../../../core/i18n/useWord";
import { useNow } from "../../../core/now";
import { wallDate } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { Card, IconButton, LogicChips } from "../parts";
import { useLists, useReference } from "../queries";
import { isActive } from "../schedule/math";
import { ScheduleDialog } from "../schedule/ScheduleDialog";
import { ScheduleSelect } from "../schedule/ScheduleSelect";
import { useScheduleText } from "../schedule/useScheduleText";
import { Row } from "../scheme/Row";
import type { RuleWords } from "../words";
import { GroupedSelect } from "./GroupedSelect";
import { ModeFlags } from "./ModeFlags";
import { TargetButton } from "./TargetButton";

interface Props {
  content: RuleContent;
  rule: Rule | null;
  words: RuleWords;
  error: string | undefined;
  onChange: (content: RuleContent) => void;
}
/** «При условии» и режимы, которые выключают правило. */
export function ConditionsCard({ error, ...props }: Props) {
  const t = useT();
  const { conditions, condLogic } = props.content;
  const any = conditions.length > 1 && condLogic === "any";
  return (
    <Card title={t("rules.cond")} error={error}>
      <ConditionRows {...props} />
      <ModeFlags rule={props.rule} />
      <p className="sub">
        {t(any ? "rules.cond.anyHint" : "rules.cond.allHint")} {t("rules.cond.more")}
      </p>
    </Card>
  );
}

/** Условия строками и «Добавить условие». */
export function ConditionRows({ content: c, rule, words, onChange }: Omit<Props, "error">) {
  const t = useT();
  const word = useWord();
  const reference = useReference();
  // Условие «режим» устарело: вместо него режим сам выключает правила
  const catalog = (reference?.ruleConditions ?? []).filter((x) => x.kind !== "mode");
  const options = catalog.map(({ kind, target }) => ({
    id: kind,
    label: word(`rules.cond.${kind}`, kind),
    group: t(kind === "time" ? "rules.cond.ofTime" : target ? "rules.cond.ofDevice" : "rules.stepg.other"),
  }));
  const many = c.conditions.length > 1;
  const any = many && c.condLogic === "any";
  const set = (conditions: RuleCondition[]) => onChange({ ...c, conditions });
  const first = useLists().schedules.find((x) => !x.builtin)?.id;
  const fresh = (kind: string): RuleCondition =>
    catalog.find((x) => x.kind === kind)?.target
      ? { kind, target: null, value: true }
      : { kind, ...(kind === "time" && first !== undefined && { scheduleId: first }) };
  return (
    <>
      {c.conditions.map((x, i) => (
        <Row at={`cond:${i}`} className="rl-row" key={i} {...(x.kind === "mode" && { style: { display: "none" } })}>
          <div className="rl-n">{t(i === 0 ? "rules.if" : any ? "rules.sum.or" : "rules.sum.and")}</div>
          <div className="rl-f">
            <GroupedSelect
              label={t("rules.aria.condKind", { n: i + 1 })}
              value={x.kind}
              unknown={t("rules.absent", { name: word(`rules.cond.${x.kind}`, x.kind) })}
              options={options}
              onChange={(kind) => {
                const next = fresh(kind);
                // Устройство подходит и новому условию — остаётся, как в старой
                const keep = "target" in next && words.suits(x.target ?? null, words.conditionKinds(next.kind));
                set(c.conditions.with(i, keep ? { ...next, target: x.target ?? null } : next));
              }}
            />
          </div>
          {x.kind === "time" ? (
            <TimeFields
              n={i + 1}
              condition={x}
              rule={rule}
              name={c.name}
              onChange={(next) => set(c.conditions.with(i, next))}
            />
          ) : (
            <TargetButton
              target={x.target ?? null}
              kinds={words.conditionKinds(x.kind)}
              words={words}
              use="then"
              fromEvent={false}
              onChange={(target) => set(c.conditions.with(i, { ...x, target }))}
            />
          )}
          {x.kind === "armed" && (
            <div className="rl-f">
              <select
                aria-label={t("rules.condState", { n: i + 1 })}
                value={x.value === false ? "no" : "yes"}
                onChange={(e) => set(c.conditions.with(i, { ...x, value: e.target.value === "yes" }))}
              >
                <option value="yes">{t("rules.cond.armed.is.yes")}</option>
                <option value="no">{t("rules.cond.armed.is.no")}</option>
              </select>
            </div>
          )}
          <IconButton icon="x" label={t("rules.remove")} onClick={() => set(c.conditions.toSpliced(i, 1))} />
        </Row>
      ))}
      {!c.conditions.length && <p className="sub">{t("rules.cond.none")}</p>}
      <div className="rl-foot">
        {catalog[0] && (
          <div className="rl-addev">
            <GroupedSelect
              label={t("rules.addCond")}
              value=""
              first={`${t("rules.addCond")}…`}
              unknown=""
              options={options}
              onChange={(kind) => set([...c.conditions, fresh(kind)])}
            />
          </div>
        )}
        {many && reference?.ruleFeatures?.includes("condAny") && (
          <LogicChips
            label={t("rules.f.condLogic")}
            value={any ? "any" : "all"}
            names={{ any: t("rules.cond.logic.any"), all: t("rules.cond.logic.all") }}
            onChange={(condLogic) => onChange({ ...c, condLogic })}
          />
        )}
      </div>
    </>
  );
}

interface TimeProps {
  /** Номер условия */
  n: number;
  condition: RuleCondition;
  rule: Rule | null;
  /** Название правила в черновике */
  name: string;
  onChange: (c: RuleCondition) => void;
}
/** Условие «Время»: расписание, его правка и что в нём сейчас. */
function TimeFields({ n, condition: c, rule, name, onChange }: TimeProps) {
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
