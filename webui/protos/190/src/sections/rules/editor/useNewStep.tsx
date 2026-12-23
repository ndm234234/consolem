import { useState } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { DEPTH_MAX, FROM_EVENT, isUnitStep, sourceFits } from "../model";
import { useReference } from "../queries";
import { creatable } from "../work/create";
import { NewTaskDialog } from "../work/NewTaskDialog";
import { runsTasks } from "../work/runs";
import { runTask } from "../work/tasks";
import type { StepContext } from "./context";
import { useStepOptions, type StepOption } from "./StepKind";

const NEW_TASK = "new:task";

/** Новый шаг правила: что предложить в этом месте и как сделать выбранное. */
export function useNewStep({ content, words }: Pick<StepContext, "content" | "words">, depth = 0) {
  const t = useT();
  const reference = useReference();
  const system = useSystem();
  const deepest = reference?.limits.ruleDepth ?? DEPTH_MAX;
  const kinds = useStepOptions(content, depth);
  // Нужного задания ещё нет: его создают отсюда же, и оно сразу встаёт в правило
  const canCreate = runsTasks(reference, content.start) && creatable(system, "task").length > 0;
  const [creating, setCreating] = useState<{ put: (step: RuleStep) => void } | null>(null);
  const options = canCreate
    ? kinds.toSpliced(kinds.findLastIndex((o) => o.id.startsWith("w:")) + 1 || kinds.length, 0, {
        id: NEW_TASK,
        label: `${t("work.new.task")}…`,
        group: t("rules.work.tasks"),
        make: () => null,
      })
    : kinds;
  const isDeep = (o: StepOption) =>
    (reference?.ruleControls ?? []).some((c) => c.branches.length > 0 && o.id === `c:${c.control}`);
  const pick = (id: string, put: (step: RuleStep) => void) => {
    if (id === NEW_TASK) {
      setCreating({ put });
      return;
    }
    const option = kinds.find((o) => o.id === id);
    const made = option?.make();
    if (!made) return;
    // Устройство из события — у любого действия, которому оно подходит
    const fromEvent =
      isUnitStep(made) &&
      made.target === null &&
      !!option?.kinds &&
      sourceFits(content, option.kinds, words.eventKinds);
    put(fromEvent ? { ...made, target: FROM_EVENT } : made);
  };
  const dialog = creating && (
    <NewTaskDialog onCreated={(task) => creating.put(runTask(task))} onClose={() => setCreating(null)} />
  );
  return {
    kinds,
    options,
    deepest,
    /** На последнем уровне веток шаг с ветками не поставить */
    optionsAt: (level: number) => (level < deepest ? options : options.filter((o) => !isDeep(o))),
    pick,
    dialog,
  };
}
