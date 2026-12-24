import { Dialog as Base } from "@base-ui/react/dialog";
import { Fragment, useEffect, type ReactNode } from "react";
import { useT } from "../core/i18n/I18n";
import { openDialogs } from "./Dialog";
import { Icon } from "./Icon";
import { useFocusBack } from "./pressed";
import { useWindowFrom } from "./useBlock";
import "./wizardWindow.css";

export interface WizardStep {
  id: string;
  label: string;
  /** До шага можно дойти */
  reach: boolean;
  /** Шаг не нужен: почему */
  off?: string | undefined;
}
interface Props {
  title: string;
  steps: readonly WizardStep[];
  current: string;
  onStep: (id: string) => void;
  /** Класс ширины окна */
  className: string;
  closeLabel: string;
  onClose: () => void;
  foot: ReactNode;
  children: ReactNode;
}
/** Полоса шагов. */
export function StepBar({ steps, current, onStep }: Pick<Props, "steps" | "current" | "onStep">) {
  const t = useT();
  const at = steps.findIndex((s) => s.id === current);
  return (
    <div className="dc-steps">
      {steps.map(({ id, label, reach, off }, i) => (
        <Fragment key={id}>
          {i > 0 && <span className="dc-st-sep" />}
          <button
            type="button"
            className={["dc-st", id === current && "on", off && "off"].filter(Boolean).join(" ")}
            disabled={!reach || off !== undefined}
            title={off}
            aria-current={id === current ? "step" : false}
            onClick={() => onStep(id)}
          >
            <span className="cp-step">{off ? "–" : i < at ? <Icon name="check" size={11} /> : i + 1}</span>
            {label}
            {off !== undefined && <span className="dc-st-off">{t("wizard.stepOff")}</span>}
          </button>
        </Fragment>
      ))}
    </div>
  );
}

/** Мастер: окно с полосой шагов. Закрывает только крестик: Esc и щелчок мимо не должны прятать начатое. */
export function WizardWindow(props: Props) {
  const { title, steps, current, onStep, className, closeLabel, onClose, foot, children } = props;
  const focusBack = useFocusBack();
  useEffect(() => {
    const add = (n: number) => openDialogs.setState((s) => ({ count: s.count + n }));
    add(1);
    return () => add(-1);
  }, []);
  useWindowFrom();
  return (
    <Base.Root open>
      <Base.Portal>
        <Base.Backdrop className="confirm open" style={{ padding: 0 }} />
        <Base.Viewport
          className="confirm open"
          style={{ background: "none", placeItems: "start center", paddingBlockStart: "4vh" }}
        >
          <Base.Popup className={`cbox bbox bbox-wide bbox-copy dc-box ${className}`} {...focusBack}>
            <div className="chead">
              <Base.Title render={<span />}>{title}</Base.Title>
              <span className="dc-tools">
                <button type="button" className="dc-x" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
                  <Icon name="x" />
                </button>
              </span>
            </div>
            <div className="cbody">
              <div className="dc-step">
                <StepBar steps={steps} current={current} onStep={onStep} />
                <div className="dc-body">{children}</div>
              </div>
            </div>
            <div className="cfoot">{foot}</div>
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}
