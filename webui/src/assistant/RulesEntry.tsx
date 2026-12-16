import { useSystem } from "../core/kinds/SystemProvider";
import { useQuery } from "@tanstack/react-query";
import type { AssistRuleEdit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { contentOf } from "../core/ruleContent";
import type { Plan } from "./chat";
import { useRuleParts } from "./ruleParts";
import { ruleAfter, scheduleOf } from "./rulesPlan";
import { plannedRuleQuery, useEditName, useToday } from "./useRulesPlan";

/** План правил: показывает сами записи, а не пересказ модели. */
export function RulesEntry({ plan, rules }: { plan: Plan; rules: readonly AssistRuleEdit[] }) {
  const t = useT();
  const { Schedule } = useRuleParts();
  const nameOf = useEditName();
  const schedules = rules.flatMap((e) =>
    e.op === "create" && e.table === "schedules" && e.ref !== undefined
      ? [{ id: `@${e.ref}`, name: scheduleOf(e).name }]
      : [],
  );
  return (
    <div>
      {plan.summary && <div className="asst-chg">{t("asst.rules.model", { text: plan.summary })}</div>}
      {rules.map((edit, i) =>
        edit.table === "schedules" ? (
          <div key={i}>
            <div className="asst-dev">{nameOf(edit)}</div>
            <Schedule schedule={scheduleOf(edit)} />
          </div>
        ) : edit.op === "create" ? (
          <NewRule key={i} edit={edit} schedules={schedules} />
        ) : (
          <EditedRule key={i} planId={plan.id} edit={edit} id={edit.id} schedules={schedules} />
        ),
      )}
    </div>
  );
}

interface Props {
  edit: AssistRuleEdit;
  schedules: readonly { id: string; name: string }[];
}
function NewRule({ edit, schedules }: Props) {
  const t = useT();
  const { Rule } = useRuleParts();
  const nameOf = useEditName();
  const { ruleField } = useSystem();
  const now = ruleAfter(edit, null, useToday() ?? "", ruleField);
  return (
    <div>
      <div className="asst-dev">{nameOf(edit)}</div>
      <Rule was={null} now={now} schedules={schedules} />
      <div className="asst-note">{t(now.enabled ? "asst.rules.willWatch" : "asst.rules.willBeOff")}</div>
    </div>
  );
}
function EditedRule({ planId, edit, id, schedules }: Props & { planId: string; id: string }) {
  const { ruleField } = useSystem();
  const t = useT();
  const problemText = useProblemText();
  const { Rule } = useRuleParts();
  const nameOf = useEditName();
  const { data: rule, error } = useQuery(plannedRuleQuery(planId, id));
  return (
    <div>
      <div className="asst-dev">{nameOf(edit, rule?.name)}</div>
      {error && <div className="asst-chg bad">{problemText(error)}</div>}
      {rule && <Rule was={contentOf(rule)} now={ruleAfter(edit, rule, "", ruleField)} schedules={schedules} />}
      {rule && (
        <div className="asst-note">{t(ruleField("logOnly") ? "asst.rules.atOnce" : "asst.rules.atOnce.noWatch")}</div>
      )}
    </div>
  );
}
