import { useState } from "react";
import type { RuleStep, RuleTarget, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { isOf } from "../../../core/kinds/abilities";
import { isAcsRelay } from "../../../core/units/acsRelay";
import { asFields, type Entry } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { acsRelayNames, withCommand } from "../acsRelay";
import { camerasOf, namedUnits, sharedArchives, sharedTours } from "../archives";
import { actionFields, systemKey } from "../catalog";
import { paramsForCameras, sameTarget } from "../keepCamera";
import { isControl, isUnitStep, sourceFits, type SystemStep, type UnitStep } from "../model";
import { useReference } from "../queries";
import { ScriptInstead } from "../scripts/ScriptInstead";
import { STEPS } from "../stepTable";
import { AlarmNote } from "./AlarmNote";
import { AlarmWho } from "./AlarmWho";
import { ControlFields } from "./ControlFields";
import { eventRefFits, hasUnitEvent, isEventRef, useCanEventRef } from "./eventRef";
import { commandFor } from "./keepCommand";
import type { StepContext } from "./context";
import { ParamGrid } from "./ParamGrid";
import { Warn } from "./PlanDialog";
import { ReplicateFrom } from "./ReplicateFrom";
import { eventCameraText } from "./eventCameraText";
import { StepParams } from "./StepParams";
import { TargetButton } from "./TargetButton";
import { useEventCameras } from "./useEventCameras";

type Props = StepContext & {
  step: RuleStep;
  onChange: (step: RuleStep) => void;
  /** Добавить шаг следом */
  onAdd: (step: RuleStep) => void;
  /** Поставить на место шага другие */
  onSwap: (steps: RuleStep[]) => void;
};

/** Поля шага. */
export function StepFields({ step, onChange, onAdd, onSwap, ...ctx }: Props) {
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
  return <UnitFields step={step} onChange={onChange} onSwap={onSwap} {...ctx} />;
}

/** Реле СКУД в «Управлять реле»: причина и кнопка, которая ставит нужное действие. */
function AcsRelayWarn(
  props: StepContext & {
    step: UnitStep;
    relays: string;
    names: { name: string; action: string };
    onSwap: (steps: RuleStep[]) => void;
  },
) {
  const { step, relays, names, onSwap, words } = props;
  const { kinds } = useSystem();
  const t = useT();
  const next = withCommand(step, words.units, kinds);
  const own = next.length > 1;
  return (
    <div className="rl-cond-sub">
      <Warn text={t("rules.step.acsRelay", { relays, ...names })}>
        <Button small onClick={() => onSwap(next)}>
          {t(own ? "rules.step.acsRelay.fixOwn" : "rules.step.acsRelay.fix")}
        </Button>
        <span>{t(own ? "rules.step.acsRelay.hintOwn" : "rules.step.acsRelay.hint", { relays, ...names })}</span>
      </Warn>
    </div>
  );
}

/** Что снял выбор другой камеры. Помнится вместе с действием и камерой: шаг на том же месте может стать другим. */
function useLost(of: string) {
  const [said, setSaid] = useState({ of: "", what: "" });
  return [said.of === of ? said.what : "", (what: string, at = of) => setSaid({ of: at, what })] as const;
}
const lostOf = (...at: unknown[]) => JSON.stringify(at);

interface UnitProps extends StepContext {
  step: UnitStep;
  onChange: (s: UnitStep) => void;
  onSwap: (steps: RuleStep[]) => void;
}
function UnitFields({ step, onChange, onSwap, ...ctx }: UnitProps) {
  const system = useSystem();
  const { kinds } = system;
  const t = useT();
  const { content, words } = ctx;
  const [lost, setLost] = useLost(lostOf(step.action, step.target));
  const cameras = useEventCameras(content, words);
  const cameraText = eventCameraText(t, cameras);
  const set = (params: Record<string, unknown>) => onChange({ ...step, params });
  const { fields, required } = actionFields(kinds, step.action, words.targetKind(step.target), step.params);
  const [swapped, setSwapped] = useState(false);
  const swap = (next: UnitStep) => {
    setSwapped(true);
    onChange(next);
  };
  /** Другие камеры: параметры, которые им не подходят, уходят той же правкой */
  const retarget = (target: RuleTarget | null, units: readonly Unit[]) => {
    if (step.action === "unit") {
      onChange({ ...step, target, params: commandFor(step, target, units) });
      return;
    }
    if (sameTarget(step.target, target)) return;
    const camerasAt = (x: RuleTarget | null) =>
      camerasOf(
        namedUnits(x, content),
        (uid) => units.find((u) => u.uid === uid) ?? words.units.get(uid),
        (kind) => isOf(system, kind, "vms.camera/1"),
      );
    const cameras = camerasAt(target);
    const next = paramsForCameras(step.action, step.params, cameras && sharedArchives(cameras));
    // Код обхода человеку ничего не говорит: имя знает прежняя камера
    const tour = sharedTours(camerasAt(step.target) ?? []).find((x) => x.id === next.lost)?.name;
    setLost(tour ?? next.lost, lostOf(step.action, target));
    onChange({ ...step, target, params: next.values });
  };
  const acsRelays = acsRelayNames(step, words.units, kinds);
  // В шаге уже есть обычные реле: сменить его действие нельзя, реле СКУД нужно своё
  const others = step.action === "output" && withCommand(step, words.units, kinds).length > 1;
  const names = { name: t("rules.step.output"), action: t("rules.step.unit") };
  return (
    <>
      <TargetButton
        target={step.target}
        kinds={words.actionKinds(step.action)}
        words={words}
        use="then"
        fromEvent={sourceFits(content, words.actionKinds(step.action), words.eventKinds)}
        eventRef={eventRefFits(content, words.actionKinds(step.action))}
        {...(step.action === "unit" && { fromEventHint: t("rules.unit.fromEventHint") })}
        {...(cameraText !== null && { eventRefHint: cameraText })}
        {...(step.action === "output" && {
          whyNot: (u, parent) =>
            isAcsRelay(kinds, u.kind, parent?.kind)
              ? t(others ? "rules.target.acsRelayOwn" : "rules.target.acsRelay", names)
              : "",
        })}
        onChange={retarget}
      />
      {acsRelays && <AcsRelayWarn step={step} relays={acsRelays} names={names} onSwap={onSwap} {...ctx} />}
      {step.action === "unit" && step.target?.fromEvent && (
        <div className="sub rl-cond-sub un-hint">{t("rules.unit.fromEventHint")}</div>
      )}
      {isEventRef(step.target) &&
        (cameras && cameras.withCamera === 0 ? (
          <div className="nt bk-warn rl-cond-sub" role="alert">
            {cameraText}
          </div>
        ) : (
          <div className="sub rl-cond-sub">{cameraText ?? t("rules.target.eventCamerasHint")}</div>
        ))}
      {STEPS[step.action] ? (
        <StepParams
          step={step}
          values={step.params}
          lost={lost}
          onLost={(what) => setLost(what)}
          onChange={set}
          {...ctx}
        />
      ) : (
        <ParamGrid
          fields={fields}
          required={required}
          values={step.params}
          action={step.action}
          target={step.target}
          lost={lost}
          onLost={(what) => setLost(what)}
          onChange={set}
          focused={swapped}
          {...ctx}
        />
      )}
      {step.action === "program" && <ScriptInstead step={step} onChange={swap} />}
      {step.action === "alarm" && <AlarmNote content={content} words={words} target={step.target} />}
      {step.action === "alarm" && <AlarmWho target={step.target} />}
    </>
  );
}

const SERVICE = new Set(["source", "action"]);
function SystemFields({ step, onChange, ...ctx }: StepContext & { step: SystemStep; onChange: (s: RuleStep) => void }) {
  const t = useT();
  const canEventRef = useCanEventRef();
  const lostAt = (x: Readonly<Record<string, unknown>>) => lostOf(systemKey(step), x["attachCameraId"]);
  const [lost, setLost] = useLost(lostAt({ ...step }));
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
        action={systemKey(step)}
        onChange={set}
        {...ctx}
      />
    );
  return (
    <>
      <StepParams
        step={step}
        values={values}
        lost={lost}
        onLost={(what, next = values) => setLost(what, lostAt(next))}
        onChange={set}
        {...ctx}
      />
      {/* Проход: человек искал здесь камеру двери, а у команды экрану поля камеры нет (прототип 177) */}
      {canEventRef && systemKey(step) === "client.view" && values["view"] === "select" && hasUnitEvent(ctx.content) && (
        <div className="sub rl-cond-sub">{t("rules.unit.viewSelectHint")}</div>
      )}
    </>
  );
}
