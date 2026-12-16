import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { StepContext } from "../editor/context";
import { Card } from "../parts";
import { FlowList } from "./FlowList";
import { isLoop } from "./flow";
import { useTasks } from "./tasks";
import "./flow.css";

interface Props extends StepContext {
  onChange: (content: RuleContent) => void;
}
/** Ход сценария карточкой: у правила, к которому не привязан объект сценария. */
export function FlowCard({ error, ...props }: Props & { error: string | undefined }) {
  const t = useT();
  return (
    <Card title={t("rules.work")} error={error}>
      <FlowBody {...props} />
    </Card>
  );
}
/** Ход сценария списком. Схема — общая с обычным правилом: scheme/. */
export function FlowBody({ onChange, ...ctx }: Props) {
  const t = useT();
  const { content } = ctx;
  const { steps } = content;
  return (
    <>
      <FlowList {...ctx} steps={steps} tasks={useTasks()} onChange={(next) => onChange({ ...content, steps: next })} />
      {!steps.some(isLoop) && <p className="sub">{t("rules.work.loopHint")}</p>}
      <p className="sub">{t("rules.work.hint")}</p>
    </>
  );
}
