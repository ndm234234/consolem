import type { Rule, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { Section } from "../../../ui/Sections";
import type { StepContext } from "../editor/context";
import { FlowLook } from "../scheme/Look";
import { RowProblems, useRowProblems } from "../rowProblems";
import { SchemeBody } from "../scheme/SchemeCard";
import { useView } from "../view";
import { worksIn } from "./flow";
import { FlowBody } from "./FlowCard";

const NO_CHECKS: readonly string[] = [];

interface Props extends Omit<StepContext, "checks"> {
  rule: Rule;
  /** Отказ сервера о ходе; пусто — нет */
  error: string;
  locked?: boolean;
  onChange: (content: RuleContent) => void;
}
/** Секция «Ход сценария»: списком или схемой. */
export function useFlowSection({ rule, error, locked = false, onChange, ...ctx }: Props): Section {
  const t = useT();
  const look = useView((s) => s.look);
  const problems = useRowProblems(ctx.content, ctx.selfId, ctx.words);
  return {
    id: "flow",
    title: t("rules.work"),
    sum: t("work.points", { n: worksIn(ctx.content.steps) }),
    actions: <FlowLook />,
    body:
      look === "scheme" ? (
        <SchemeBody
          content={ctx.content}
          rule={rule}
          words={ctx.words}
          errors={error ? [error] : []}
          edit={locked ? undefined : { ...ctx, checks: NO_CHECKS, onChange }}
        />
      ) : (
        <fieldset disabled={locked} style={{ display: "contents" }}>
          {error && (
            <div className="nt err" role="alert">
              {error}
            </div>
          )}
          <RowProblems value={problems}>
            <FlowBody {...ctx} checks={NO_CHECKS} onChange={onChange} />
          </RowProblems>
        </fieldset>
      ),
  };
}
