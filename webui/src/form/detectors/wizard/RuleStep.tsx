import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { RuleCreate } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsQuery } from "../../../core/units/lists";
import { Confirm } from "../../../ui/Confirm";
import { paramsFit } from "../../rules/fit";
import { takesRecords } from "../../storage/archive";
import { editWizard, ruleByKind, type RuleChoice, type WizardDraft } from "./draft";
import { firesOther } from "./groups";
import { plannedRules, useRuleParts } from "./ruleParts";
import { ownDetRule } from "./rules";
import { togglePick } from "./eventPick";
import { useOtherWhen } from "./say";
import type { WizardPlan } from "./usePlan";

const MINUTES = [5, 10, 30, 60];
// Правку человека смена вида не сбрасывает
const put = (change: Partial<RuleChoice>) =>
  editWizard(({ rule }) => ({ rule: { ...rule, ...change, touched: true } }));

const putBroken = (ruleBroken: boolean) => editWizard(() => ({ ruleBroken }));

/** Шаг «Правило»: что делать, когда детектор сработает. */
export function RuleStep({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const { Events, Editor } = useRuleParts();
  const { rule } = draft;
  const { events } = plan;
  const rules = plannedRules(draft, plan);
  const other = useOtherWhen(plan);
  const [first] = rules;
  return (
    <section className="cp-col">
      <div className="cp-scroll">
        <div className="dc-sec">{t("det.wz.if")}</div>
        {plan.offered.length > 1 ? (
          <EventPicks draft={draft} plan={plan} />
        ) : plan.choice && firesOther(plan.choice) ? (
          rules.map((_, i) => (
            <div className="dc-plan" key={i}>
              {other}
            </div>
          ))
        ) : (
          <Events rules={rules} />
        )}
        {events.length > 1 && <p className="sub dc-note">{t("det.wz.rulesAbout", { n: events.length })}</p>}
        {rule.lost && rule.mode === "custom" && <div className="nt">{t("det.wz.webAgain")}</div>}
        {rule.detailed && first ? (
          <>
            <Editor rule={first} onChange={(own) => put({ mode: "custom", own })} onBroken={putBroken} />
            <button type="button" className="dc-more" onClick={() => put({ detailed: false })}>
              {t("det.wz.simple")}
            </button>
          </>
        ) : (
          <Simple draft={draft} plan={plan} first={first} />
        )}
      </div>
    </section>
  );
}
/** События вида флажками (прототип 158): правила — только на отмеченные. */
function EventPicks({ draft, plan: { choice, offered, events } }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  if (!choice) return null;
  const on = new Set(events.map((e) => e.event));
  const pick = (code: string, checked: boolean) =>
    editWizard(({ events: all }) => ({ events: { ...all, [choice.key]: togglePick(events, code, checked) } }));
  return (
    <>
      <div className="exp-checks" style={{ marginBlockEnd: 8 }} role="group" aria-label={t("det.wz.evs")}>
        {offered.map(({ event, label }) => (
          <label className="chk" key={event}>
            <input type="checkbox" checked={on.has(event)} onChange={(e) => pick(event, e.target.checked)} /> {label}
          </label>
        ))}
      </div>
      {!events.length && draft.rule.mode !== "none" ? (
        <div className="nt err" role="alert">
          {t("det.wz.evsNone")}
        </div>
      ) : (
        events.length < offered.length && <p className="sub dc-note">{t("det.wz.evsRest")}</p>
      )}
    </>
  );
}

const detail = () =>
  editWizard(({ rule }) => {
    const simple = rule.mode === "add" || rule.mode === "none";
    return {
      rule: { ...rule, detailed: true, touched: true, ...(simple && { mode: rule.own ? "custom" : "record" }) },
    };
  });

/** Готовые варианты правила. */
function Simple({ draft, plan, first }: { draft: WizardDraft; plan: WizardPlan; first: RuleCreate | undefined }) {
  const t = useT();
  const { Actions, Issues } = useRuleParts();
  const [asked, setAsked] = useState<"record" | "alarm" | null>(null);
  const { rule } = draft;
  const { rules } = plan;
  const pick = (mode: RuleChoice["mode"]) => {
    if (mode === "custom") detail();
    else if (rule.own && (mode === "record" || mode === "alarm")) setAsked(mode);
    else put({ mode });
  };
  const option = (mode: RuleChoice["mode"], title: string, about: ReactNode, more?: ReactNode) => (
    <>
      <label className={rule.mode === mode ? "rl-opt on" : "rl-opt"}>
        <input type="radio" name="detRule" checked={rule.mode === mode} onChange={() => pick(mode)} />
        <span>
          <b>{title}</b>
          <small>{about}</small>
        </span>
      </label>
      {rule.mode === mode && more}
    </>
  );
  const record = <RecordFields rule={rule} plan={plan} />;
  return (
    <>
      <div className="dc-sec" style={{ marginBlockStart: 14 }}>
        {t("det.wz.then")}
      </div>
      <div className="dc-opts" role="radiogroup" aria-label={t("det.wz.then")}>
        {option("record", t("det.wz.record"), t("det.wz.recordAbout"), record)}
        {option("alarm", t("det.wz.alarm"), t("det.wz.alarmAbout"), record)}
        {rule.own &&
          option(
            "custom",
            t("det.wz.own"),
            <Actions rules={plannedRules({ ...draft, rule: { ...rule, mode: "custom" } }, plan).slice(0, 1)} />,
          )}
        {rules.length > 0 &&
          option(
            "add",
            t("det.wz.addTo"),
            t("det.wz.addToAbout"),
            <div className="dc-sub">
              <select
                aria-label={t("det.wz.rule")}
                value={rule.pick ?? ""}
                onChange={(e) => put({ pick: e.target.value || null })}
              >
                <option value="">{t("det.wz.pickRule")}</option>
                {rules.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <p className="sub dc-note">{t("det.wz.addToHelp")}</p>
            </div>,
          )}
        {option("none", t("det.wz.nothing"), t("det.wz.nothingAbout"))}
      </div>
      {ruleByKind(rule) && plan.choice && (
        <p className="sub dc-note dc-rule-why">
          {rule.mode === "alarm" ? t("det.wz.byKindAlarm", { n: plan.choice.name }) : t("det.wz.byKind")}
        </p>
      )}
      {ownDetRule(rule, plan) && <p className="sub dc-note">{t("det.wz.ownRule")}</p>}
      {first && rule.mode !== "add" && rule.mode !== "none" && <Issues rule={first} onBroken={putBroken} />}
      <button type="button" className="dc-more" onClick={detail}>
        {t("det.wz.detailed")}
      </button>
      {asked && (
        <Confirm
          title={t("det.wz.replace")}
          action={t(asked === "alarm" ? "det.wz.alarm" : "det.wz.record")}
          onConfirm={() => put({ mode: asked, own: undefined })}
          onClose={() => setAsked(null)}
        >
          {t("det.wz.replaceAbout")}
        </Confirm>
      )}
    </>
  );
}

/** Сколько записывать и куда. */
function RecordFields({ rule, plan: { events, toArchive } }: { rule: RuleChoice; plan: WizardPlan }) {
  const t = useT();
  const system = useSystem();
  const all = useQuery({ ...unitsQuery({ implements: "vms.archive/1" }), enabled: toArchive }).data ?? [];
  const archives = all.filter((a) => takesRecords(system, a) || a.uid === rule.archive);
  return (
    <div className="dc-sub dc-rec">
      <select
        aria-label={t("det.wz.length")}
        value={rule.minutes ?? ""}
        onChange={(e) => put({ minutes: e.target.value === "" ? null : Number(e.target.value) })}
      >
        {MINUTES.map((n) => (
          <option key={n} value={n}>
            {t("det.wz.minutes", { n })}
          </option>
        ))}
        {events.every((e) => e.ends) && paramsFit(system.kinds, "record", { duration: "event" }) && (
          <option value="">{t("det.wz.whileEvent")}</option>
        )}
      </select>
      {toArchive && (
        <select
          aria-label={t("det.wz.archive")}
          value={rule.archive ?? ""}
          onChange={(e) => put({ archive: e.target.value })}
        >
          <option value="">{t("det.wz.archiveOwn")}</option>
          {archives.map(({ uid, name }) => (
            <option key={uid} value={uid}>
              {name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
