import { useState } from "react";
import type { Rule, RuleCondition, RuleContent, RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { ConditionFields } from "../editor/ConditionFields";
import { ModeFlags } from "../editor/ModeFlags";
import { OrderList } from "../editor/OrderList";
import { RunAtFields } from "../editor/RunAtCard";
import { TriggerFields } from "../editor/TriggerFields";
import { ManualOnly, WhenLogic } from "../editor/WhenFields";
import { LogicChips } from "../parts";
import { useProblems } from "../ruleIssue";
import { useRuleWords } from "../words";
import { NodeDialog } from "./NodeDialog";

interface Common {
  content: RuleContent;
  rule: Rule | null;
  onClose: () => void;
}
interface ItemProps<T> extends Common {
  /** Место среди событий или условий */
  index: number;
  item: T;
  isNew: boolean;
  /** Правило, каким оно станет с этой правкой */
  withItem: (item: T) => RuleContent;
  onSave: (item: T) => void;
  onRemove: () => void;
}
/** Окно события: вид, объект, уточнения. */
export function TriggerDialog(props: ItemProps<RuleTrigger>) {
  const { index, item, isNew, withItem, onSave, onRemove, onClose, rule } = props;
  const t = useT();
  const [trigger, setTrigger] = useState(item);
  const next = withItem(trigger);
  // Имена — и у того, что выбрали здесь: в правиле на странице этих объектов ещё нет
  const words = useRuleWords([next]);
  const problem = useProblems(words, [next]).items(next, rule?.id ?? null).triggers[index];
  const n = index + 1;
  return (
    <NodeDialog
      title={t(isNew ? "rules.eventDlg.new" : "rules.eventDlg.edit", { n })}
      save={t(isNew ? "rules.addEvent" : "rules.eventDlg.save")}
      remove={isNew ? undefined : t("rules.eventDlg.remove")}
      onSave={() => onSave(trigger)}
      onRemove={onRemove}
      problem={problem}
      size="low"
      onClose={onClose}
    >
      <div className="rl-row st-dlg-f kind">
        <TriggerFields
          label={t("rules.aria.triggerKind", { n })}
          trigger={trigger}
          words={words}
          onChange={setTrigger}
        />
      </div>
      <p className="sub">{t("rules.matchHint")}</p>
    </NodeDialog>
  );
}
/** Окно условия: вид, расписание или объекты. */
export function ConditionDialog(props: ItemProps<RuleCondition>) {
  const { content, index, item, isNew, withItem, onSave, onRemove, onClose, rule } = props;
  const t = useT();
  const [condition, setCondition] = useState(item);
  const next = withItem(condition);
  const words = useRuleWords([next]);
  const problem = useProblems(words, [next]).items(next, rule?.id ?? null).conditions[index];
  const n = index + 1;
  return (
    <NodeDialog
      title={t(isNew ? "rules.condDlg.new" : "rules.condDlg.edit", { n })}
      save={t(isNew ? "rules.addCond" : "rules.condDlg.save")}
      remove={isNew ? undefined : t("rules.condDlg.remove")}
      onSave={() => onSave(condition)}
      onRemove={onRemove}
      problem={problem}
      size="low"
      onClose={onClose}
    >
      <div className="rl-row st-dlg-f kind">
        <ConditionFields
          n={n}
          condition={condition}
          rule={rule}
          name={content.name}
          words={words}
          onChange={setCondition}
        />
      </div>
    </NodeDialog>
  );
}

interface WholeProps extends Common {
  onSave: (content: RuleContent) => void;
}
/** Окно «Запуск»: связка и окно событий, «Только вручную», порядок правил — или дни и время. */
export function StartDialog({ content, rule, onSave, onClose }: WholeProps) {
  const t = useT();
  const [draft, setDraft] = useState(content);
  const problem = useProblems(useRuleWords([draft]), [draft]).items(draft, rule?.id ?? null).start;
  const many = draft.triggers.length > 1;
  return (
    <NodeDialog
      title={t("rules.start")}
      save={t("rules.startDlg.save")}
      onSave={() => onSave(draft)}
      // Событий ещё нет — об этом говорит сама схема
      problem={draft.start === "event" && !draft.triggers.length ? undefined : problem}
      onClose={onClose}
    >
      {draft.start === "schedule" ? (
        <RunAtFields content={draft} onChange={setDraft} />
      ) : (
        <>
          {many && (
            <>
              <div className="rl-foot">
                <WhenLogic content={draft} onChange={setDraft} />
              </div>
              <p className="sub">{t(draft.whenLogic === "any" ? "rules.matchHint.any" : "rules.matchHint.all")}</p>
            </>
          )}
          <ManualOnly content={draft} onChange={setDraft} />
          <OrderList rule={rule} content={draft} />
        </>
      )}
    </NodeDialog>
  );
}
/** Окно «Условия»: все сразу или любое. */
export function LogicDialog({ content, onSave, onClose }: Pick<WholeProps, "content" | "onSave" | "onClose">) {
  const t = useT();
  const [draft, setDraft] = useState(content);
  const any = draft.condLogic === "any";
  return (
    <NodeDialog
      title={t("rules.condDlg.logic")}
      save={t("rules.condDlg.logicSave")}
      onSave={() => onSave(draft)}
      onClose={onClose}
    >
      <LogicChips
        label={t("rules.f.condLogic")}
        value={any ? "any" : "all"}
        names={{ any: t("rules.cond.logic.any"), all: t("rules.cond.logic.all") }}
        onChange={(condLogic) => setDraft({ ...draft, condLogic })}
      />
      <p className="sub">{t(any ? "rules.cond.anyHint" : "rules.cond.allHint")}</p>
    </NodeDialog>
  );
}
/** Окно режимов: отметку консоль пишет в документ режимов сразу. */
export function ModesDialog({ rule, onClose }: Pick<Common, "rule" | "onClose">) {
  const t = useT();
  return (
    <Dialog
      title={t("rules.modesDlg.title")}
      className="st-dlg modes"
      wide
      onClose={onClose}
      foot={
        <Button primary onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      <ModeFlags rule={rule} />
      {rule && <p className="sub">{t("rules.modesDlg.atOnce")}</p>}
    </Dialog>
  );
}
