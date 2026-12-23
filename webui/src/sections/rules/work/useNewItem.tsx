import { useState } from "react";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { taskOptions, useStepOptions, type StepOption } from "../editor/StepKind";
import { DEPTH_MAX, isControl } from "../model";
import { useReference } from "../queries";
import { creatable } from "./create";
import { newLoop } from "./flow";
import { NewTaskDialog } from "./NewTaskDialog";
import { runTask, type Tasks } from "./tasks";

/** Задания ещё нет: завести его, не уходя со сценария */
const NEW_TASK = "new:task";
const JUMPS = ["continue", "break"] as const;

/** Новый пункт сценария: задания, действия, ход выполнения. Один список, как у правил; задания — первыми. */
export function useNewItem(content: RuleContent, tasks: Tasks | null) {
  const t = useT();
  const reference = useReference();
  const system = useSystem();
  const { control } = system;
  const deepest = reference?.limits.ruleDepth ?? DEPTH_MAX;
  const [creating, setCreating] = useState<{ put: (step: RuleStep) => void } | null>(null);
  // Следующий пункт и так ждёт конца прежнего. Чем кончится сценарий после «Прервать», контракт ещё не сказал
  const own = useStepOptions(content, 0)
    .filter((o) => o.id !== "c:after" && o.id !== "c:abort")
    .map((o): StepOption => ({ ...o, make: () => withoutEvent(o.make(), t("rules.work.ask")) }));
  const flow = t("rules.ctl");
  const runs = control("runWork") ? taskOptions(tasks?.values() ?? [], t("rules.work.tasks")) : [];
  const jumps = JUMPS.filter(control).map((jump): StepOption => ({
    id: `c:${jump}`,
    label: t(`rules.ctl.${jump}`),
    group: flow,
    make: () => ({ control: jump }),
  }));
  const loops: StepOption[] = control("loop")
    ? [
        {
          id: "c:loop",
          label: t("rules.work.loop"),
          group: flow,
          alias: t("rules.work.loopFind"),
          make: () => newLoop(),
        },
      ]
    : [];
  const branching = (o: StepOption) =>
    (reference?.ruleControls ?? []).some((c) => c.branches.length > 0 && o.id === `c:${c.control}`);
  /** Чем может быть пункт на этом уровне веток */
  const kindsAt = (depth: number, looped: boolean): StepOption[] => [
    ...runs,
    ...(depth < deepest ? own : own.filter((o) => !branching(o))),
    // Повтора внутри повтора не бывает: запуск называет один раунд
    ...(!looped && depth < deepest ? loops : []),
    ...(looped ? jumps : []),
  ];
  const canCreate = control("runWork") && creatable(system, "task").length > 0;
  const optionsAt = (depth: number, looped: boolean) =>
    canCreate
      ? kindsAt(depth, looped).toSpliced(runs.length, 0, {
          id: NEW_TASK,
          label: `${t("work.new.task")}…`,
          group: t("rules.work.tasks"),
          make: () => null,
        })
      : kindsAt(depth, looped);
  const pick = (id: string, put: (step: RuleStep) => void) => {
    if (id === NEW_TASK) {
      setCreating({ put });
      return;
    }
    const made = [...runs, ...own, ...loops, ...jumps].find((o) => o.id === id)?.make();
    if (made) put(made);
  };
  const dialog = creating && (
    <NewTaskDialog onCreated={(task) => creating.put(runTask(task))} onClose={() => setCreating(null)} />
  );
  return { deepest, kindsAt, optionsAt, pick, dialog };
}
/** События у сценария нет: «устройство из события» и «{камера}» в вопросе ему не подходят */
function withoutEvent(s: RuleStep | null, text: string): RuleStep | null {
  if (!s || !isControl(s)) return s;
  return s.control === "check" ? { ...s, target: null } : s.control === "ask" ? { ...s, text } : s;
}
