import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { asFields, type Entry } from "../../../form/schema";
import { actionFields, systemKey } from "../catalog";
import { isControl, isUnitStep, sourceFits, type SystemStep, type UnitStep } from "../model";
import { useReference } from "../queries";
import { STEPS } from "../stepTable";
import { callOf, scenarioOf, scenarioStep, taskOf, taskStep, useWork } from "../work/data";
import { CallFields } from "../work/CallFields";
import { OpenObject } from "../work/OpenPart";
import { AlarmNote } from "./AlarmNote";
import { AlarmWho } from "./AlarmWho";
import { ControlFields } from "./ControlFields";
import type { StepContext } from "./context";
import { MailVia } from "./MailVia";
import { ParamGrid } from "./ParamGrid";
import { ReplicateFrom } from "./ReplicateFrom";
import { StepParams } from "./StepParams";
import { TargetButton } from "./TargetButton";

type Props = StepContext & {
  step: RuleStep;
  onChange: (step: RuleStep) => void;
  /** Добавить шаг следом */
  onAdd: (step: RuleStep) => void;
};

/** Поля шага. */
export function StepFields({ step, onChange, onAdd, ...ctx }: Props) {
  const { parts, scenarios } = useWork();
  const task = taskOf(step);
  const scenario = scenarioOf(step);
  if (task !== null) {
    const part = parts.find((p) => p.id === task);
    return (
      <>
        <OpenObject page={{ type: "part", id: task }} />
        <CallFields
          inputs={part?.inputs ?? []}
          call={callOf(step)}
          timeoutMin={part?.timeoutMin}
          onChange={(call) => onChange(taskStep(task, call))}
        />
      </>
    );
  }
  if (scenario !== null)
    return (
      <>
        <OpenObject page={{ type: "scenario", id: scenario }} />
        <CallFields
          inputs={scenarios.find((s) => s.id === scenario)?.inputs ?? []}
          call={callOf(step)}
          onChange={(call) => onChange(scenarioStep(scenario, call))}
        />
      </>
    );
  if (isControl(step)) return <ControlFields step={step} onChange={onChange} {...ctx} />;
  if (!isUnitStep(step)) return <SystemFields step={step} onChange={onChange} {...ctx} />;
  if (step.action === "replicateFrom")
    return (
      <ReplicateFrom
        step={step}
        words={ctx.words}
        selfId={ctx.selfId}
        content={ctx.content}
        onChange={onChange}
        onAdd={onAdd}
      />
    );
  return <UnitFields step={step} onChange={onChange} {...ctx} />;
}

function UnitFields({ step, onChange, ...ctx }: StepContext & { step: UnitStep; onChange: (s: UnitStep) => void }) {
  const { kinds } = useSystem();
  const { content, words } = ctx;
  const set = (params: Record<string, unknown>) => onChange({ ...step, params });
  const { fields, required } = actionFields(kinds, step.action, words.targetKind(step.target), step.params);
  return (
    <>
      <TargetButton
        target={step.target}
        kinds={words.actionKinds(step.action)}
        words={words}
        use="then"
        fromEvent={sourceFits(content, words.actionKinds(step.action), words.eventKinds)}
        onChange={(target) => onChange({ ...step, target })}
      />
      {STEPS[step.action] ? (
        <StepParams step={step} values={step.params} onChange={set} {...ctx} />
      ) : (
        <ParamGrid fields={fields} required={required} values={step.params} words={words} onChange={set} />
      )}
      {step.action === "alarm" && <AlarmNote content={content} words={words} target={step.target} />}
      {step.action === "alarm" && <AlarmWho target={step.target} />}
    </>
  );
}

const SERVICE = new Set(["source", "action"]);
function SystemFields({ step, onChange, ...ctx }: StepContext & { step: SystemStep; onChange: (s: RuleStep) => void }) {
  const declared = useReference()?.ruleActions.find((a) => systemKey(a) === systemKey(step));
  const values = Object.fromEntries(Object.entries(step).filter(([name]) => !SERVICE.has(name)));
  const set = (next: Record<string, unknown>) => onChange({ source: step.source, action: step.action, ...next });
  const fields = declared?.fields ?? [];
  if (!STEPS[systemKey(step)])
    return (
      <ParamGrid
        fields={fields.map((f): Entry => [f.id, f.schema ? asFields(f.schema) : { type: "string" }])}
        required={fields.filter((f) => !f.optional).map((f) => f.id)}
        values={values}
        words={ctx.words}
        onChange={set}
      />
    );
  return (
    <>
      <StepParams step={step} values={values} onChange={set} {...ctx} />
      {step.action === "email" && <MailVia />}
    </>
  );
}
