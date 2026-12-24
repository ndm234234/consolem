import { Dialog as Base } from "@base-ui/react/dialog";
import { useEffect, type ReactNode } from "react";
import { openDialogs } from "./Dialog";
import { Icon } from "./Icon";
import { useFocusBack } from "./pressed";
import { StepBar, type WizardStep } from "./WizardWindow";
import { useWindowFrom } from "./useBlock";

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
/** Мастер добавления: окно у верха экрана. Закрывает только крестик. */
export function WizWindow(props: Props) {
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
        <Base.Viewport className="mask wz-mask open">
          <Base.Popup className={`dr wz-win ${className}`} {...focusBack}>
            <div className="dh">
              <Base.Title id="wizT" render={<b />}>
                {title}
              </Base.Title>
              <span className="wz-tools">
                <button type="button" className="dc-x" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
                  <Icon name="x" />
                </button>
              </span>
            </div>
            <div className="st wz-bar">
              <StepBar steps={steps} current={current} onStep={onStep} />
            </div>
            <div className="db">{children}</div>
            <div className="df">{foot}</div>
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}
