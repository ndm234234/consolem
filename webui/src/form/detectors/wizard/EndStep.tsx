import { FormattedMessage } from "react-intl";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useValueText } from "../../useValueText";
import { Icon } from "../../../ui/Icon";
import { editWizard, type WizardDraft } from "./draft";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { changesOf, pipelineOf } from "../pipeline/pipeline";
import { needsLine, streamAt } from "./plan";
import { ZoneText } from "./SetupStep";
import { firesOther } from "./groups";
import { plannedRules } from "./ruleParts";
import { PlanRows, RuleSay, useOtherWhen } from "./say";
import type { WizardPlan } from "./usePlan";

/** Шаг «Проверка»: всё, что произойдёт. Ничего ещё не записано. */
export function EndStep({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const text = useText();
  const { fit, skipped, choice, schema } = plan;
  const valueText = useValueText();
  const ruleText = useRuleText(draft, plan);
  const otherWhen = useOtherWhen(plan);
  const rules = plannedRules(draft, plan);
  if (!choice) return null;
  const other = firesOther(choice) ? otherWhen : "";
  const noLine = fit.filter((c) => needsLine(choice, draft.zones[c.uid])).length;
  const { ruleParams, pipeline, ...values } = draft.values;
  const ruleSchema = choice.option?.ruleSchema?.properties ?? {};
  // Строка плана — «поле: значение», поля правила Profile M — по схеме устройства
  const changed = [
    ...Object.entries(values).map(([name, value]) => [schema.properties?.[name] ?? {}, name, value] as const),
    ...Object.entries(isRecord(ruleParams) ? ruleParams : {}).map(
      ([name, value]) => [ruleSchema[name] ?? {}, name, value] as const,
    ),
  ]
    .map(([field, name, value]) => `${text(field["x-label"]) || name}: ${valueText(field, value)}`)
    .concat(changesOf(null, pipelineOf(pipeline), t).map(({ label, to }) => `${label}: ${to}`));
  const streamText = (c: Unit) => {
    const list = plan.world.streams.get(c.uid);
    if (choice.option || !list?.length) return "—";
    const s = streamAt(plan.world, c, plan.ask.stream);
    return s.name || s.id;
  };
  return (
    <section className="cp-col">
      <div className="cp-scroll">
        <p className="dc-total">
          <FormattedMessage
            id="det.wz.totalBold"
            values={{ n: fit.length, cameras: fit.length, b: (text) => <b>{text}</b> }}
          />
        </p>
        {[...skipped].map(([reason, n]) => (
          <div className="dc-plan-s" key={reason}>
            {t("det.wz.skip", { name: choice.name, n, reason })}
          </div>
        ))}
        {plan.repeats > 0 && (
          <div className="dc-plan-s">{t("det.wz.repeats", { name: choice.name, n: plan.repeats })}</div>
        )}
        <table className="bk-table">
          <thead>
            <tr>
              <th>{"#"}</th>
              <th>{t("det.wz.camera")}</th>
              <th>{t("det.main")}</th>
              <th>{t("det.wz.streamCol")}</th>
              <th>{t("det.wz.zone")}</th>
            </tr>
          </thead>
          <tbody>
            {fit.map((c, i) => (
              <tr key={c.uid}>
                <td className="bk-num">{i + 1}</td>
                <td>{c.name}</td>
                <td>{choice.name}</td>
                <td>{streamText(c)}</td>
                <td>
                  <ZoneText camera={c.uid} choice={choice} draft={draft} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {noLine > 0 && (
          <div className="nt bk-warn">
            <Icon name="triangle-alert" /> {t("det.wz.noLine", { n: noLine })}
          </div>
        )}
        <div className="dc-sec" style={{ marginBlockStart: 12 }}>
          {t("det.wz.detProps")}
        </div>
        <div className="dc-plan">
          <div>{choice.name}</div>
          <div className="dc-plan-s">{changed.join("; ") || t("det.wz.detSame")}</div>
        </div>
        <div className="dc-sec dc-sec-act" style={{ marginBlockStart: 12 }}>
          <span>{t("det.wz.ruleOn")}</span>
          {plan.events.length > 0 && plan.withRules && (
            <button type="button" className="lk" onClick={() => editWizard(() => ({ step: "rule" }))}>
              {t("det.wz.change")}
            </button>
          )}
        </div>
        {ruleText === null ? (
          <>
            <RuleSay draft={draft} first={rules[0]} />
            <p className="sub dc-note">
              {other
                ? t(plan.perDetector ? "det.wz.rulesAfter" : "det.wz.ruleAfter")
                : t("det.wz.ruleWith", { n: plan.events.length })}
            </p>
            <PlanRows rules={rules} other={other} />
          </>
        ) : draft.rule.mode === "none" && plan.events.length > 0 && plan.withRules ? (
          <RuleSay draft={draft} first={undefined} />
        ) : (
          <p className="sub dc-note">{ruleText}</p>
        )}
        <label className="dc-on">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => editWizard(() => ({ enabled: e.target.checked }))}
          />
          <span>{t("det.wz.enable")}</span>
        </label>
      </div>
    </section>
  );
}

function useRuleText({ rule }: WizardDraft, { events, rules, withRules }: WizardPlan): string | null {
  const t = useT();
  if (!events.length || !withRules) return t("det.wz.noRule");
  if (rule.mode === "none") return t("det.wz.withoutRule");
  if (rule.mode === "add") {
    const picked = rules.find((r) => r.id === rule.pick);
    return picked ? t("det.wz.toRule", { name: picked.name }) : t("det.wz.notPicked");
  }
  return null;
}
