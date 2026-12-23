import { useRef, useState } from "react";
import type { UnitKind } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dialog } from "../../../ui/Dialog";
import { Dock } from "../../../ui/Dock";
import { WizardWindow } from "../../../ui/WizardWindow";
import { CamerasStep } from "./CamerasStep";
import {
  closeWizard,
  dropWizard,
  editWizard,
  hasWork,
  startWizard,
  STEPS,
  useWizard,
  wizard,
  type StepId,
  type WizardDraft,
} from "./draft";
import { EndStep } from "./EndStep";
import { needsWeb } from "./ownRule";
import { RuleStep } from "./RuleStep";
import { SetupStep } from "./SetupStep";
import { useCreate } from "./useCreate";
import { useCheck } from "./useCheck";
import { detectorKind, usePlan, type WizardPlan } from "./usePlan";
import { WhatStep } from "./WhatStep";

const LABEL: Record<StepId, MessageKey> = {
  what: "det.wz.step.what",
  cams: "det.wz.step.cams",
  setup: "det.wz.step.setup",
  rule: "det.wz.step.rule",
  end: "det.wz.step.end",
};
// Ширину окна для шага знает общая таблица стилей
const WIDTH: Record<StepId, string> = {
  what: "dc-w-what",
  cams: "dc-w-cams",
  setup: "dc-w-zones",
  rule: "dc-w-rule",
  end: "dc-w-end",
};
const stepsOf = ({ camera }: WizardDraft) => STEPS.filter((s) => s !== "cams" || !camera);

/** Мастер добавления детекторов: окно, а пока оно закрыто — строка с черновиком. */
export function DetectorWizard() {
  const t = useT();
  const system = useSystem();
  const draft = useWizard((s) => s.draft);
  const open = useWizard((s) => s.open);
  const asked = useWizard((s) => s.asked);
  const [dropping, setDropping] = useState(false);
  const kind = detectorKind(system);
  if (!kind || !draft) return null;
  const drop = () => {
    if (hasWork(draft)) setDropping(true);
    else dropWizard();
  };
  return (
    <>
      {open ? (
        <Window draft={draft} kind={kind} onDrop={drop} />
      ) : (
        hasWork(draft) && <Folded draft={draft} onDrop={drop} />
      )}
      {dropping && (
        <Confirm
          title={t("det.wz.drop")}
          action={t("det.wz.dropAction")}
          cancel={t("add.stay")}
          danger
          onConfirm={dropWizard}
          onClose={() => setDropping(false)}
        >
          {t("det.wz.dropAbout")}
        </Confirm>
      )}
      {asked && (
        <Unfinished
          onResume={() => wizard.setState({ asked: null, open: true })}
          onRestart={() => startWizard(asked.camera, asked.start)}
          onClose={() => wizard.setState({ asked: null })}
        />
      )}
    </>
  );
}

/** Черновик начат в другом месте: продолжить его или начать заново. Esc и крестик оставляют всё как есть. */
function Unfinished({ onResume, onRestart, onClose }: Record<"onResume" | "onRestart" | "onClose", () => void>) {
  const t = useT();
  const main = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      title={t("det.wz.begun")}
      focus={main}
      onEnter={onResume}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onRestart}>{t("det.wz.restart")}</Button>
          <Button ref={main} primary onClick={onResume}>
            {t("det.wz.continue")}
          </Button>
        </>
      }
    >
      {t("det.wz.restartAbout")}
    </Dialog>
  );
}

function Folded({ draft, onDrop }: { draft: WizardDraft; onDrop: () => void }) {
  const t = useT();
  const flash = useWizard((s) => s.flash === true);
  const steps = stepsOf(draft);
  return (
    <Dock
      title={t("det.wz.dock")}
      note={[
        t("det.wz.dockStep", {
          n: steps.indexOf(draft.step) + 1,
          total: steps.length,
          step: t(LABEL[draft.step]),
        }),
        t("det.wz.dockKinds", { n: draft.choice ? 1 : 0 }),
        !draft.camera && t("det.wz.dockCameras", { n: draft.cameras.length }),
      ]
        .filter(Boolean)
        .join(" · ")}
      flash={flash}
      onFlashed={() => wizard.setState({ flash: false })}
      resume={t("det.wz.continue")}
      drop={t("det.wz.dropAction")}
      onResume={() => wizard.setState({ open: true })}
      onDrop={onDrop}
    />
  );
}

function Window({ draft, kind, onDrop }: { draft: WizardDraft; kind: UnitKind; onDrop: () => void }) {
  const t = useT();
  const problemText = useProblemText();
  const plan = usePlan(draft, kind);
  const { busy, create } = useCreate();
  const checked = useCheck();
  const { fit, skipped, events, offered, choice, withRules, perDetector } = plan;
  // Все флажки событий сняты — событий нет не у вида, а в выборе: шаг остаётся, «Далее» ждёт выбора
  const ruleOff = plan.ready && choice !== null && fit.length > 0 && (!offered.length || !withRules);
  const steps = stepsOf(draft);
  const usable = steps.filter((s) => s !== "rule" || !ruleOff);
  const ok: Record<StepId, boolean> = {
    what: choice !== null && (!draft.camera || fit.length > 0),
    cams: fit.length > 0,
    setup: true,
    rule:
      !draft.ruleBroken &&
      !needsWeb(draft.rule) &&
      (draft.rule.mode !== "custom" || !!draft.rule.own?.steps.length) &&
      (draft.rule.mode === "none" || events.length > 0),
    end: true,
  };
  const step = usable.includes(draft.step) ? draft.step : "end";
  const at = usable.indexOf(step);
  const go = (id: StepId | undefined) => id && editWizard(() => ({ step: id }));
  // Вперёд с «Настройки» — сначала пределы вида на сервере
  const forward = async (id: StepId | undefined) => {
    if (!id) return;
    if (step === "setup" && usable.indexOf(id) > at && !(await checked.check(draft, plan))) return;
    go(id);
  };
  const next = usable[at + 1];
  const before = usable[at - 1];
  const missed = [...skipped.values()].reduce((a, b) => a + b, 0);
  const summary = !choice
    ? t("det.wz.sum.what")
    : fit.length
      ? [t("det.wz.total", { n: fit.length, cameras: fit.length }), missed && t("det.wz.sum.skip", { n: missed })]
          .filter(Boolean)
          .join(" · ")
      : t("det.wz.sum.cams");
  const { mode, pick } = draft.rule;
  const withRule =
    !fit.length || ruleOff || mode === "none"
      ? ""
      : mode === "add"
        ? pick && t("det.wz.andAdd")
        : t("det.wz.andRules", { n: perDetector ? fit.length : events.length });
  return (
    <WizardWindow
      title={draft.camera ? t("det.wz.titleOne", { name: draft.camera.name }) : t("det.wz.title")}
      steps={steps.map((id, i) => ({
        id,
        label: t(LABEL[id]),
        reach: steps.slice(0, i).every((s) => ok[s]),
        off: id === "rule" && ruleOff ? t("det.wz.noRule") : undefined,
      }))}
      current={step}
      onStep={(id) => void forward(steps.find((s) => s === id))}
      // Подробное правило шире простого; «Проверка» после него того же размера: «Создать» встаёт на место «Далее»
      className={(step === "rule" || step === "end") && draft.rule.detailed ? `dc-w-${step}-adv` : WIDTH[step]}
      closeLabel={t("det.wz.close")}
      onClose={closeWizard}
      foot={
        <>
          <Button onClick={onDrop}>{t("common.cancel")}</Button>
          <span className="tfoot-gap" />
          <span className="dc-sum">{summary}</span>
          {before && <Button onClick={() => go(before)}>{t("det.wz.back")}</Button>}
          {next ? (
            <Button primary busy={checked.busy} disabled={!ok[step]} onClick={() => void forward(next)}>
              {t("det.wz.next")}
            </Button>
          ) : (
            <Button primary busy={busy} disabled={!fit.length || !plan.ready} onClick={() => void create(draft, plan)}>
              {[t("det.wz.create", { n: fit.length }), withRule].filter(Boolean).join(" ")}
            </Button>
          )}
        </>
      }
    >
      {plan.error ? (
        <div className="nt err">{problemText(plan.error)}</div>
      ) : (
        <Step step={step} draft={draft} plan={plan} onNext={() => void forward(next)} />
      )}
    </WizardWindow>
  );
}

interface StepProps {
  step: StepId;
  draft: WizardDraft;
  plan: WizardPlan;
  onNext: () => void;
}
function Step({ step, draft, plan, onNext }: StepProps) {
  switch (step) {
    case "what":
      return <WhatStep draft={draft} plan={plan} />;
    case "cams":
      return <CamerasStep draft={draft} plan={plan} />;
    case "setup":
      return <SetupStep draft={draft} plan={plan} onNext={onNext} />;
    case "rule":
      return <RuleStep draft={draft} plan={plan} />;
    case "end":
      return <EndStep draft={draft} plan={plan} />;
  }
}
