import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { Change } from "../changes";
import { useChanges } from "../useChanges";
import type { RuleWords } from "../words";
import { FootBar } from "./FootBar";
import { PlanDialog } from "./PlanDialog";

interface Props {
  was: RuleContent;
  content: RuleContent;
  words: RuleWords;
  /** Что не так с правилом */
  problems: readonly string[];
  /** Цели из нескольких доменов, а шагу это нельзя */
  crosses: boolean;
  /** Окно плана открыто */
  open: boolean;
  onOpen: (open: boolean) => void;
  onReset: () => void;
  onApply: () => Promise<void>;
  creating?: boolean;
}
/** Подвал правки: сколько изменено, сброс и план. */
export function RuleFoot({
  was,
  content,
  words,
  problems,
  crosses,
  open,
  onOpen,
  onReset,
  onApply,
  creating = false,
}: Props) {
  const t = useT();
  const diff = useChanges(words)(was, content);
  const created: Change = {
    label: t("rules.c.created"),
    before: "—",
    after: t("rules.c.willCreate", { name: content.name }),
  };
  const name = t("rules.f.name");
  const changes = creating ? [created, ...diff.filter((c) => c.label !== name)] : diff;
  return (
    <>
      <FootBar name={content.name} changes={changes} onReset={onReset} onPlan={() => onOpen(true)} />
      {open && (
        <PlanDialog
          was={creating ? null : was}
          content={content}
          changes={changes}
          words={words}
          problems={problems}
          crosses={crosses}
          onClose={() => onOpen(false)}
          onApply={onApply}
        />
      )}
    </>
  );
}
