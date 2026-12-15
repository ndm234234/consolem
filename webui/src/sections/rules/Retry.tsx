import { useState } from "react";
import { createAction } from "../../core/api/action";
import { retryRuleFire } from "../../core/api/gen/contract";
import type { Rule, RuleFire, RuleFireStepsItem, RuleRetryRequest } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { allSteps } from "./model";
import { useAct } from "./queries";
import { same } from "./rebase";
import { useMayRun } from "./runRight";
import { doneOf } from "./useFires";
import type { TraceText } from "./useTraceText";
import { showFire } from "./view";

/** Отказало само действие, а не правило, которое запустил шаг. */
export const retryable = (s: RuleFireStepsItem) =>
  s.state === "fail" && !s.control && s.action !== null && s.action.action !== "runrule";

interface Props {
  rule: Rule;
  fire: RuleFire;
  text: TraceText;
  whyNot: string | null;
  /** Время запуска, если запусков с отказом несколько */
  at?: string;
  /** Показать новый запуск */
  onDone?: (fire: RuleFire) => void;
}
/** Повторить действия, которые отказали. */
export function Retry({ rule, fire, text, whyNot, at, onDone = showFire }: Props) {
  const t = useT();
  const { can } = useSystem();
  const act = useAct();
  // Повтор — тот же ручной запуск: без «Выполнения» на правило его нет (0.79.0)
  const mayRun = useMayRun(rule.id);
  const [asking, setAsking] = useState(false);
  const [retry] = useState(() =>
    createAction<RuleRetryRequest, RuleFire>((body) => retryRuleFire(rule.id, fire.id, body)),
  );
  const failed = fire.steps.filter(retryable);
  if (!can("retryRuleFire") || !mayRun) return null;
  const steps = allSteps(rule.steps);
  const changed = failed.some((s) => !steps.some((x) => same(x, s.action)));
  const run = async () => {
    const res = await act(["ruleFires"], () => retry({}));
    if (!res) return;
    onDone(res.value);
    toast(t("rules.retried", doneOf(res.value)));
  };
  return (
    <div className="rl-retry">
      <Button small title={whyNot ?? undefined} disabled={whyNot !== null} onClick={() => setAsking(true)}>
        {t("rules.retry", { n: failed.length })}
      </Button>
      {at !== undefined && (
        <>
          {" "}
          <span className="sub">{at}</span>
        </>
      )}
      {asking && (
        <Confirm
          title={t("rules.retry.title")}
          action={t("rules.retry.do")}
          onConfirm={() => void run()}
          onClose={() => setAsking(false)}
        >
          <p>{t("rules.retry.text")}</p>
          <ul className="bk-del">
            {failed.map((s, i) => {
              const why = text.message(s.reason);
              return <li key={i}>{text.step(s) + (why && ` — ${why}`)}</li>;
            })}
          </ul>
          <p>{t("rules.retry.rest")}</p>
          {changed && <div className="nt bk-warn">{t("rules.retry.changed")}</div>}
        </Confirm>
      )}
    </div>
  );
}
